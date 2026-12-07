// Contatos com a IA pausada (modo humano). A IA pausa sozinha quando falha (processarMensagem.js) ou
// quando o diagnóstico termina; o consultor também pausa pela ficha. Aqui o consultor vê todos,
// inclusive os que ainda não têm card no Kanban, e reativa a IA (regra 2: só o consultor troca o modo).
// Desde 07/12/2026 o consultor também pausa a IA de qualquer número digitado (família e amigos que escrevem no WhatsApp do
// bot, inclusive quem ainda nunca escreveu) e reinicia a conversa de um número sem card (apaga o histórico com o bot; na
// próxima mensagem a pessoa recebe as boas-vindas da triagem de novo). Celular brasileiro vale com e sem o nono dígito.

import { mascarar, mesmoTelefone, normalizarTelefoneBR, variantesTelefone } from "../lib/telefone.js";
import { ErroLeads, MODO_HUMANO, MODO_IA } from "./leads.js";

export async function listarContatosPausados(db) {
  const { rows } = await db.execute({
    sql: `SELECT c.phone_number, c.nome, c.origem, c.updated_at,
            (SELECT o.id FROM oportunidades o WHERE o.phone_number = c.phone_number ORDER BY o.id DESC LIMIT 1) AS oportunidade_id,
            (SELECT 1 FROM aprovacoes_pendentes a WHERE a.phone_number = c.phone_number AND a.status = 'aguardando' LIMIT 1) AS aguardando
          FROM contatos c WHERE c.status_relacionamento = ?
          ORDER BY c.updated_at DESC LIMIT 200`,
    args: [MODO_HUMANO],
  });
  // Um número pausado pelo consultor pode existir nas duas formas (com e sem o nono dígito): mostra uma vez só.
  const unicos = rows.filter((r, i) => rows.findIndex((x) => mesmoTelefone(x.phone_number, r.phone_number)) === i);
  return unicos.map((r) => ({
    telefone: r.phone_number,
    nome: r.nome ?? null,
    origem: r.origem ?? null,
    pausado_em: r.updated_at,
    oportunidade_id: r.oportunidade_id == null ? null : Number(r.oportunidade_id),
    aguardando_aprovacao: Boolean(r.aguardando),
  }));
}

/** Volta a IA para o contato. A próxima mensagem dele é respondida pela IA. */
export async function reativarContato(db, entrada) {
  const telefone = normalizarTelefoneBR(entrada?.telefone);
  if (!telefone) throw new ErroLeads("Telefone inválido.", 400);
  const v = variantesTelefone(telefone);
  const r = await db.execute({
    sql: `UPDATE contatos SET status_relacionamento = ?, updated_at = CURRENT_TIMESTAMP
          WHERE phone_number IN (${v.map(() => "?").join(", ")}) AND status_relacionamento = ?`,
    args: [MODO_IA, ...v, MODO_HUMANO],
  });
  if (r.rowsAffected === 0) throw new ErroLeads("Contato não encontrado ou já está com a IA ativa.", 404);
  console.info(`[contatos] IA reativada para ${mascarar(telefone)}`);
  return { telefone, status_relacionamento: MODO_IA };
}

const marcas = (v) => v.map(() => "?").join(", ");

/**
 * Pausa a IA de um número digitado pelo consultor, mesmo sem card e mesmo que ele nunca tenha escrito: a IA não responde
 * mais (nem as boas-vindas). Sem cadastro ainda, grava o número nas duas formas do celular brasileiro, porque não dá para
 * saber com qual delas o WhatsApp vai mandar.
 */
export async function pausarNumero(db, entrada) {
  const telefone = normalizarTelefoneBR(entrada?.telefone);
  if (!telefone) throw new ErroLeads("Telefone inválido. Digite com DDD, ex.: (11) 98888-7777.", 400);
  const v = variantesTelefone(telefone);
  const existentes = await db.execute({ sql: `SELECT phone_number FROM contatos WHERE phone_number IN (${marcas(v)})`, args: v });
  const alvo = existentes.rows.length ? existentes.rows.map((r) => r.phone_number) : v;
  for (const numero of alvo) {
    await db.execute({
      sql: `INSERT INTO contatos (phone_number, status_relacionamento) VALUES (?, ?)
            ON CONFLICT (phone_number) DO UPDATE SET status_relacionamento = excluded.status_relacionamento, updated_at = CURRENT_TIMESTAMP`,
      args: [numero, MODO_HUMANO],
    });
  }
  console.info(`[contatos] IA pausada pelo consultor para ${mascarar(telefone)}`);
  return { telefone, status_relacionamento: MODO_HUMANO };
}

/**
 * Reinicia a conversa de um número sem card: apaga o histórico com o bot, a triagem, o diagnóstico em andamento e os
 * diagnósticos recusados. Na próxima mensagem, a pessoa é tratada como contato novo (boas-vindas da triagem). Com card ou
 * diagnóstico aguardando aprovação, recusa: aí o caminho é a ficha do card (ou "Apagar dados do cliente").
 */
export async function reiniciarConversa(db, entrada) {
  const telefone = normalizarTelefoneBR(entrada?.telefone);
  if (!telefone) throw new ErroLeads("Telefone inválido. Digite com DDD, ex.: (11) 98888-7777.", 400);
  const v = variantesTelefone(telefone);
  const preso = await db.execute({
    sql: `SELECT 1 FROM oportunidades WHERE phone_number IN (${marcas(v)})
          UNION ALL SELECT 1 FROM aprovacoes_pendentes WHERE phone_number IN (${marcas(v)}) AND status IN ('aguardando', 'aprovado')
          LIMIT 1`,
    args: [...v, ...v],
  });
  if (preso.rows.length) {
    throw new ErroLeads("Esse número tem card no Kanban ou diagnóstico aguardando aprovação; resolva pela ficha do card.", 409);
  }
  const passos = [
    ["mensagens", `DELETE FROM mensagens_historico WHERE phone_number IN (${marcas(v)})`],
    ["diagnosticos", `DELETE FROM aprovacoes_pendentes WHERE phone_number IN (${marcas(v)})`],
    ["contato", `DELETE FROM contatos WHERE phone_number IN (${marcas(v)})`],
  ];
  const itens = {};
  const tx = await db.transaction("write");
  try {
    for (const [chave, sql] of passos) itens[chave] = (await tx.execute({ sql, args: v })).rowsAffected;
    await tx.commit();
  } catch (erro) {
    if (!tx.closed) await tx.rollback();
    throw erro;
  } finally {
    tx.close();
  }
  if (!itens.contato && !itens.mensagens) throw new ErroLeads("Esse número não tem conversa com o bot.", 404);
  console.info(`[contatos] conversa reiniciada para ${mascarar(telefone)}: ${JSON.stringify(itens)}`);
  return { telefone, reiniciado: true, itens };
}
