// Processamento de um evento do webhook do OpenWA.
// Payload (OpenWA): { event, timestamp, sessionId, idempotencyKey, deliveryId, data: { id, from, to,
//   chatId, body, type, timestamp, fromMe, isGroup, kind, contact?: { name?, pushName? }, senderPhone? } }

import { getDb, registrarEventoSeNovo } from "../lib/db.js";
import { chatIdDoTelefone, digitos, mascarar, mesmoTelefone, telefoneDoChatId, variantesTelefone } from "../lib/telefone.js";
import { enviarMensagemWhatsApp } from "./whatsappService.js";
import { responderComAgente } from "./agente.js";
import { finalizarDiagnostico, tratarRespostaAdmin } from "./aprovacao.js";
import { admitidoNoPiloto, configPiloto } from "../lib/piloto.js";
import { lerMensagemDoSite } from "../lib/origemSite.js";
import { configLimitesIA, cortarMensagem } from "../lib/limitesIA.js";
import { motivoFalhaIA } from "../lib/motivoFalhaIA.js";
import { MENSAGEM_BOAS_VINDAS } from "./triagem.js";
import { comandoDeConversa, tratarComandoConversa } from "./analiseConversa.js";

export const STATUS_PAUSADO = "pausado_humano";

/** Dependências reais; os testes passam versões falsas. */
export function contextoPadrao() {
  return {
    db: getDb(),
    enviar: enviarMensagemWhatsApp,
    adminNumero: process.env.ADMIN_WHATSAPP_NUMBER,
    agente: responderComAgente,
    piloto: configPiloto(),
    limitesIA: configLimitesIA(),
    soAbordagem: modoSoAbordagem(),
  };
}

/**
 * Modo "só abordagem" (pedido do consultor em 08/12/2026, enquanto o novo roteiro não fica pronto): todo contato
 * que não está pausado recebe só a mensagem de abordagem (boas-vindas), uma vez; o bot pausa e avisa o consultor.
 * Sem IA, sem diagnóstico. Ligado por padrão; `BOT_SO_ABORDAGEM=false` volta ao roteiro completo.
 */
export function modoSoAbordagem(env = process.env) {
  return String(env.BOT_SO_ABORDAGEM ?? "").trim().toLowerCase() !== "false";
}

export const MOTIVO_ABORDAGEM = "chamou no WhatsApp e recebeu a mensagem de abordagem";

export function textoLimiteIA(telefone, limite) {
  return `⚠️ *Limite da IA atingido:* o contato +${telefone} recebeu ${limite} respostas da IA na última hora. A IA foi pausada nesse contato para proteger o custo. Responda você pelo WhatsApp do bot ou reative a IA pela ficha.`;
}

/** Telefone do remetente: do chatId (@c.us) ou, para privacy id (@lid), do senderPhone do OpenWA. */
function telefoneDoRemetente(msg) {
  return telefoneDoChatId(msg.from) ?? (digitos(msg.senderPhone) || null);
}

export function textoAlertaFalhaIA(telefone, motivo) {
  return [
    `⚠️ *Alerta Operacional:* A IA de triagem encontrou uma instabilidade ao atender o lead +${telefone}. O bot foi pausado para que você assuma o contato manual.`,
    motivo ? `Motivo provável: ${motivo}` : null,
  ].filter(Boolean).join("\n");
}

/** Pausa o bot do contato e avisa o consultor. Falha no aviso fica no log, não derruba nada. */
async function alertarFalhaIA(ctx, telefone, erro) {
  console.error(`[agente] falha da IA para ${mascarar(telefone)}: ${erro?.message ?? erro}`);
  await ctx.db.execute({
    sql: "UPDATE contatos SET status_relacionamento = ?, updated_at = CURRENT_TIMESTAMP WHERE phone_number = ?",
    args: [STATUS_PAUSADO, telefone],
  });
  try {
    await ctx.enviar(chatIdDoTelefone(ctx.adminNumero), textoAlertaFalhaIA(telefone, motivoFalhaIA(erro).texto));
  } catch (e) {
    console.error(`[agente] alerta ao consultor não foi enviado: ${e?.message ?? e}`);
  }
}

/** Triagem mandou para o consultor: pausa o bot do contato e avisa no WhatsApp do consultor. */
export function textoEncaminhamento({ telefone, nome, motivo, mensagem }) {
  const trecho = String(mensagem ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  return [
    `📩 *Atendimento para você:* +${telefone}${nome ? ` (${nome})` : ""} ${motivo}.`,
    trecho ? `Última mensagem: "${trecho}"` : null,
    "O bot foi pausado nesse contato: responda pelo WhatsApp do bot. Para devolver à IA: Kanban → contatos com a IA pausada.",
  ].filter(Boolean).join("\n");
}

async function encaminharAoConsultor(ctx, telefone, motivo, mensagem) {
  await ctx.db.execute({
    sql: "UPDATE contatos SET status_relacionamento = ?, updated_at = CURRENT_TIMESTAMP WHERE phone_number = ?",
    args: [STATUS_PAUSADO, telefone],
  });
  const { rows } = await ctx.db.execute({ sql: "SELECT nome FROM contatos WHERE phone_number = ?", args: [telefone] });
  try {
    await ctx.enviar(chatIdDoTelefone(ctx.adminNumero), textoEncaminhamento({ telefone, nome: rows[0]?.nome, motivo, mensagem }));
  } catch (e) {
    console.error(`[triagem] aviso de encaminhamento não enviado (${mascarar(telefone)}): ${e?.message ?? e}`);
  }
  console.info(`[triagem] ${mascarar(telefone)} encaminhado ao consultor`);
}

/** Janela em que uma mensagem enviada pelo sistema (IA ou painel) volta como eco no `message.sent`. */
export const JANELA_ECO_MIN = 10;
const esperarPadrao = (ms) => new Promise((r) => setTimeout(r, ms));

/** A mensagem já está gravada como envio do sistema (resposta da IA ou disparo pelo painel)? */
async function ehEcoDoSistema(db, telefone, conteudo) {
  const janela = `-${JANELA_ECO_MIN} minutes`;
  const { rows } = await db.execute({
    sql: `SELECT 1 FROM mensagens_historico
          WHERE phone_number = ? AND role IN ('assistant', 'consultor') AND content = ? AND created_at >= datetime('now', ?)
          UNION ALL
          SELECT 1 FROM interacoes_cliente i JOIN oportunidades o ON o.id = i.oportunidade_id
          WHERE i.tipo = 'whatsapp_enviado' AND i.mensagem = ? AND i.created_at >= datetime('now', ?)
            AND (i.destinatario = ? OR o.phone_number = ?)
          LIMIT 1`,
    args: [telefone, conteudo, janela, conteudo, janela, telefone, telefone],
  });
  return rows.length > 0;
}

/**
 * `message.sent`: o que sai do celular do bot. O OpenWA manda esse evento também para o que a IA e o painel
 * enviaram pela API; esses já estão no histórico e são descartados (eco). O resto foi o consultor digitando no
 * celular: entra no histórico como "consultor" (com ou sem card, menos números IGNORADOS sem card); nunca aciona a IA e
 * nunca muda o modo de um contato existente (regra 2: só o consultor troca, pela ficha).
 */
async function registrarEnvioDoCelular(ctx, msg) {
  const { db } = ctx;
  if (msg.fromMe !== true) return { acao: "ignorado_evento" };
  if (!msg.id) return { acao: "ignorado_sem_id" };
  if (msg.isGroup || msg.isStatusBroadcast || (msg.kind && msg.kind !== "individual")) {
    return { acao: "ignorado_nao_individual" };
  }
  const telefone = telefoneDoChatId(msg.chatId) ?? telefoneDoChatId(msg.to);
  if (!telefone) return { acao: "ignorado_sem_telefone" };
  // Avisos ao consultor (aprovação, alertas) não são conversa com cliente.
  if (ctx.adminNumero && mesmoTelefone(telefone, ctx.adminNumero)) return { acao: "ignorado_admin" };

  // Desde 08/12/2026 (análise da conversa do consultor) o que o consultor digita é guardado para todo contato, com ou sem
  // card; só fica de fora o número que ele mandou IGNORAR (família, amigos) e que não tem card.
  const variantes = variantesTelefone(telefone);
  const existentes = await db.execute({
    sql: `SELECT c.phone_number, COALESCE(c.analise_ignorar, 0) AS ignorar,
                 EXISTS (SELECT 1 FROM oportunidades o WHERE o.phone_number = c.phone_number) AS tem_card
          FROM contatos c WHERE c.phone_number IN (${variantes.map(() => "?").join(", ")})
          ORDER BY tem_card DESC`,
    args: variantes,
  });
  const existente = existentes.rows[0];
  if (existente && Number(existente.ignorar) === 1 && Number(existente.tem_card) !== 1) return { acao: "ignorado_numero_ignorado" };
  const alvo = existente?.phone_number ?? telefone;

  // Reentrega do mesmo evento pelo OpenWA: já tratado.
  const visto = await db.execute({ sql: "SELECT 1 FROM eventos_processados WHERE message_id = ?", args: [msg.id] });
  if (visto.rows.length) return { acao: "duplicado" };

  const conteudo = msg.body ? String(msg.body) : `[${msg.type ?? "mensagem"}]`;
  // O eco pode chegar antes de a IA ou o painel gravarem o envio: confere de novo depois de uma espera curta.
  let eco = await ehEcoDoSistema(db, alvo, conteudo);
  if (!eco) {
    await (ctx.esperar ?? esperarPadrao)(ctx.esperaEcoMs ?? 4000);
    eco = await ehEcoDoSistema(db, alvo, conteudo);
  }
  if (eco) {
    await registrarEventoSeNovo(msg.id, "openwa", db);
    return { acao: "ignorado_eco" };
  }

  const tx = await db.transaction("write");
  try {
    const novo = await tx.execute({
      sql: "INSERT OR IGNORE INTO eventos_processados (message_id, provider) VALUES (?, 'openwa')",
      args: [msg.id],
    });
    if (novo.rowsAffected === 0) {
      await tx.rollback();
      return { acao: "duplicado" };
    }
    if (!existente) {
      // Conversa que o consultor começou: o contato nasce com o bot pausado (sem abordagem quando a pessoa responder).
      await tx.execute({
        sql: `INSERT INTO contatos (phone_number, status_relacionamento, triagem) VALUES (?, ?, 'encaminhado')
              ON CONFLICT (phone_number) DO NOTHING`,
        args: [alvo, STATUS_PAUSADO],
      });
    }
    await tx.execute({
      sql: "INSERT INTO mensagens_historico (phone_number, role, content) VALUES (?, 'consultor', ?)",
      args: [alvo, conteudo],
    });
    await tx.execute({ sql: "UPDATE contatos SET updated_at = CURRENT_TIMESTAMP WHERE phone_number = ?", args: [alvo] });
    await tx.commit();
  } catch (erro) {
    if (!tx.closed) await tx.rollback();
    throw erro;
  } finally {
    tx.close();
  }
  console.info(`[webhook] mensagem do consultor pelo celular para ${mascarar(telefone)} registrada`);
  return { acao: "salvo_consultor" };
}

/** Modo só abordagem: manda a abordagem (se o contato ainda não recebeu), pausa o bot e avisa o consultor. */
async function abordarEPassar(ctx, telefone, msg, conteudo) {
  const { db } = ctx;
  const { rows } = await db.execute({ sql: "SELECT triagem FROM contatos WHERE phone_number = ?", args: [telefone] });
  const jaAbordado = rows[0]?.triagem != null;
  if (!jaAbordado) {
    await ctx.enviar(msg.from, MENSAGEM_BOAS_VINDAS, { idempotencyKey: `abordagem-${msg.id}`.slice(0, 255) });
    await db.execute({
      sql: "INSERT INTO mensagens_historico (phone_number, role, content) VALUES (?, 'assistant', ?)",
      args: [telefone, MENSAGEM_BOAS_VINDAS],
    });
    await db.execute({
      sql: "UPDATE contatos SET triagem = 'encaminhado', updated_at = CURRENT_TIMESTAMP WHERE phone_number = ?",
      args: [telefone],
    });
  }
  await encaminharAoConsultor(ctx, telefone, jaAbordado ? "mandou mensagem (bot só na abordagem)" : MOTIVO_ABORDAGEM, conteudo);
  return { acao: jaAbordado ? "encaminhado" : "abordado" };
}

export async function processarEventoOpenWA(ctx, payload) {
  const { db } = ctx;
  if (payload?.event === "message.sent") return registrarEnvioDoCelular(ctx, payload.data ?? {});
  if (payload?.event !== "message.received") return { acao: "ignorado_evento" };

  const msg = payload.data ?? {};
  if (msg.fromMe === true) return { acao: "ignorado_proprio" };
  if (!msg.id) return { acao: "ignorado_sem_id" };
  if (msg.isGroup || msg.isStatusBroadcast || (msg.kind && msg.kind !== "individual")) {
    return { acao: "ignorado_nao_individual" };
  }

  // Configuração conferida ANTES de marcar o evento como processado: com ela faltando,
  // a mensagem não pode ser consumida e perdida.
  if (!ctx.adminNumero) throw new Error("ADMIN_WHATSAPP_NUMBER não configurado.");

  const telefone = telefoneDoRemetente(msg);
  if (!telefone) {
    console.warn("[webhook] remetente @lid sem senderPhone; ative RESOLVE_LID_TO_PHONE=true no OpenWA");
    return { acao: "ignorado_sem_telefone" };
  }

  if (mesmoTelefone(telefone, ctx.adminNumero)) {
    // Deduplicação idempotente: o mesmo messageId só é processado uma vez.
    if (!(await registrarEventoSeNovo(msg.id, "openwa", db))) return { acao: "duplicado" };
    // RESUMO / CARD / NÃO / IGNORAR sobre uma conversa (services/analiseConversa.js); o resto é o SIM/NÃO das aprovações.
    const cmd = await comandoDeConversa(db, msg.body);
    if (cmd) return tratarComandoConversa(ctx, cmd);
    return tratarRespostaAdmin(ctx, msg.body);
  }

  // Modo piloto: contato novo só entra se veio do site (frase do formulário) ou é número de teste.
  // Fora disso, nada é gravado (nem o evento): conversas pessoais do chip não viram contato.
  if (ctx.piloto?.ativo) {
    const existe = await db.execute({ sql: "SELECT 1 FROM contatos WHERE phone_number = ?", args: [telefone] });
    if (existe.rows.length === 0 && !admitidoNoPiloto(ctx.piloto, telefone, msg.body)) {
      console.info(`[piloto] mensagem de ${mascarar(telefone)} ignorada (fora do piloto)`);
      return { acao: "ignorado_piloto" };
    }
  }

  // Deduplicação + contato + histórico numa transação só: ou o evento fica registrado junto com
  // a mensagem salva, ou nada fica (antes, uma falha no meio marcava o evento e perdia a mensagem).
  const doSite = msg.body ? lerMensagemDoSite(msg.body, ctx.piloto?.gatilho) : null;
  // O nome digitado no formulário vale mais que o nome do perfil do WhatsApp.
  const nome = doSite?.formulario.nome || msg.contact?.pushName || msg.contact?.name || null;
  const limites = ctx.limitesIA ?? configLimitesIA({});
  const conteudo = msg.body ? cortarMensagem(msg.body, limites.maxCaracteres) : `[${msg.type ?? "mensagem"}]`;
  let status;
  const tx = await db.transaction("write");
  try {
    const novo = await tx.execute({
      sql: "INSERT OR IGNORE INTO eventos_processados (message_id, provider) VALUES (?, 'openwa')",
      args: [msg.id],
    });
    if (novo.rowsAffected === 0) {
      await tx.rollback();
      return { acao: "duplicado" };
    }
    await tx.execute({
      // Origem e dados do site só preenchem o que estiver vazio: a primeira origem fica.
      sql: `INSERT INTO contatos (phone_number, nome, origem, dados_site) VALUES (?, ?, ?, ?)
            ON CONFLICT (phone_number) DO UPDATE
            SET nome = COALESCE(contatos.nome, excluded.nome),
                origem = COALESCE(contatos.origem, excluded.origem),
                dados_site = COALESCE(contatos.dados_site, excluded.dados_site),
                updated_at = CURRENT_TIMESTAMP`,
      args: [telefone, nome, doSite?.origem ?? null, doSite ? JSON.stringify(doSite.formulario) : null],
    });
    await tx.execute({
      sql: "INSERT INTO mensagens_historico (phone_number, role, content) VALUES (?, 'user', ?)",
      args: [telefone, conteudo],
    });
    const { rows } = await tx.execute({
      sql: "SELECT status_relacionamento FROM contatos WHERE phone_number = ?",
      args: [telefone],
    });
    status = rows[0]?.status_relacionamento;
    await tx.commit();
  } catch (erro) {
    if (!tx.closed) await tx.rollback();
    throw erro;
  } finally {
    tx.close();
  }

  if (status === STATUS_PAUSADO) {
    // Transbordo humano: a IA não responde; a mensagem fica só no histórico.
    return { acao: "salvo_pausado" };
  }

  if (ctx.soAbordagem) return abordarEPassar(ctx, telefone, msg, conteudo);

  // Teto de respostas da IA por contato: passou, pausa e avisa o consultor (a mensagem já ficou no histórico).
  const respondidas = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM mensagens_historico
          WHERE phone_number = ? AND role = 'assistant' AND created_at >= datetime('now', '-1 hours')`,
    args: [telefone],
  });
  if (Number(respondidas.rows[0].n) >= limites.respostasPorHora) {
    await db.execute({
      sql: "UPDATE contatos SET status_relacionamento = ?, updated_at = CURRENT_TIMESTAMP WHERE phone_number = ?",
      args: [STATUS_PAUSADO, telefone],
    });
    console.warn(`[agente] limite de ${limites.respostasPorHora} respostas/hora atingido para ${mascarar(telefone)}; IA pausada`);
    try {
      await ctx.enviar(chatIdDoTelefone(ctx.adminNumero), textoLimiteIA(telefone, limites.respostasPorHora));
    } catch (e) {
      console.error(`[agente] aviso de limite não enviado: ${e?.message ?? e}`);
    }
    return { acao: "limite_ia" };
  }

  let resposta;
  try {
    resposta = await ctx.agente({ db, telefone, chatId: msg.from, mensagem: conteudo });
  } catch (erro) {
    // Zero lead perdido: IA fora (erro, cota, tempo esgotado ou recusa) → consultor assume.
    await alertarFalhaIA(ctx, telefone, erro);
    return { acao: "falha_ia" };
  }

  // O consultor pode ter assumido a conversa enquanto a IA pensava: confere de novo antes de enviar.
  const agora = await db.execute({
    sql: "SELECT status_relacionamento FROM contatos WHERE phone_number = ?",
    args: [telefone],
  });
  if (agora.rows[0]?.status_relacionamento === STATUS_PAUSADO) return { acao: "salvo_pausado" };

  if (resposta?.texto) {
    await ctx.enviar(msg.from, resposta.texto, { idempotencyKey: `resposta-${msg.id}`.slice(0, 255) });
    await db.execute({
      sql: "INSERT INTO mensagens_historico (phone_number, role, content) VALUES (?, 'assistant', ?)",
      args: [telefone, resposta.texto],
    });
  }
  if (resposta?.encaminhar) {
    await encaminharAoConsultor(ctx, telefone, resposta.encaminhar.motivo, conteudo);
    return { acao: "encaminhado" };
  }
  if (resposta?.diagnosticoFinal) {
    const { id } = await finalizarDiagnostico(ctx, telefone, resposta.diagnosticoFinal);
    return { acao: "aguardando_aprovacao", pendenciaId: id };
  }
  console.info(`[webhook] mensagem de ${mascarar(telefone)} registrada`);
  return { acao: resposta?.texto ? "respondido" : "salvo" };
}
