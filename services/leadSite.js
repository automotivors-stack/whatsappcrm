// Leads do formulário do site alexandretheofilo.com.br (decisão do consultor, 20/12/2026).
// O site manda o formulário para POST /api/webhooks/site com "Authorization: Bearer <SITE_LEADS_CHAVE>".
// O card nasce DIRETO em "Contato Recebido", sem o SIM (exceção à regra 1 escolhida pelo consultor): quem preencheu o
// formulário pediu o contato. Próximo contato = agora + 1 hora (o site promete resposta em até 1 hora).
// O contato fica com a IA PAUSADA (regra 2), como no cadastro manual, e o consultor recebe um aviso no WhatsApp dele na
// hora. Aviso que falha não perde o lead: o card já está no Kanban.
// Telefone que já tem card: não cria outro; anota o novo pedido no topo das observações do card e puxa o próximo contato para
// daqui a 1 hora (se o card estiver ativo).

import { timingSafeEqual } from "node:crypto";
import { MENSAGEM_LIMITE, limparTexto } from "../lib/textoLivre.js";
import { chatIdDoTelefone, formatarTelefone, mascarar, normalizarTelefoneBR } from "../lib/telefone.js";
import { dataHoraCurta } from "../lib/proximoContato.js";
import { paraBanco } from "../lib/agenda.js";
import { ErroLeads, MODO_HUMANO } from "./leads.js";

export const ORIGEM_CARD_SITE = "site";
export const HORARIOS_SITE = ["Manhã", "Tarde", "Noite"];
export const FORMAS_SITE = ["Telefone", "WhatsApp", "E-mail"];
export const MIN_CHAVE_SITE = 32;
export const PRAZO_RESPOSTA_MS = 60 * 60_000;
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FASE_SEM_PERFIL = "Sem perfil";

/** Confere a chave do site em tempo constante. Sem SITE_LEADS_CHAVE (ou curta demais), nada abre (falha fechada). */
export function chaveSiteValida(cabecalho, chave = process.env.SITE_LEADS_CHAVE) {
  if (!chave || chave.length < MIN_CHAVE_SITE || !cabecalho) return false;
  const a = Buffer.from(String(cabecalho));
  const b = Buffer.from(`Bearer ${chave}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Valida o que o site mandou. Obrigatórios: nome, empresa, e-mail, telefone, melhor horário e forma de contato
 * (os mesmos do formulário). Opcionais: origem (página), estimativa da calculadora, faixa e dor.
 * @returns {{ dados: object } | { erros: Record<string,string> }}
 */
export function validarLeadSite(entrada) {
  if (!entrada || typeof entrada !== "object") return { erros: { geral: "Corpo inválido." } };
  const erros = {};
  const d = {};
  d.nome = limparTexto(entrada.nome, 120);
  if (d.nome.length < 2) erros.nome = "Informe o nome.";
  d.empresa = limparTexto(entrada.empresa, 120);
  if (d.empresa.length < 2) erros.empresa = "Informe a empresa.";
  d.email = limparTexto(entrada.email, 254).toLowerCase();
  if (!EMAIL_VALIDO.test(d.email)) erros.email = "E-mail inválido.";
  d.telefone = normalizarTelefoneBR(entrada.telefone);
  if (!d.telefone) erros.telefone = "Telefone com DDD.";
  d.horario = String(entrada.horario ?? "");
  if (!HORARIOS_SITE.includes(d.horario)) erros.horario = "Melhor horário inválido.";
  d.contato = String(entrada.contato ?? "");
  if (!FORMAS_SITE.includes(d.contato)) erros.contato = "Forma de contato inválida.";
  d.origem = limparTexto(entrada.origem, 80) || null;
  d.estimativa = limparTexto(entrada.estimativa, 40) || null;
  d.faixa = limparTexto(entrada.faixa, 60) || null;
  d.dor = limparTexto(entrada.dor, MENSAGEM_LIMITE, { manterLinhas: true }) || null;
  return Object.keys(erros).length ? { erros } : { dados: d };
}

/** Texto que vai nas observações do card. */
export function observacaoDoSite(d, agora) {
  return [
    `🌐 Formulário do site (${dataHoraCurta(agora)})`,
    `Melhor horário: ${d.horario} · Forma de contato: ${d.contato}`,
    d.origem && `Página: ${d.origem}`,
    d.estimativa && `Estimativa da calculadora: ${d.estimativa}`,
    d.faixa && `Faixa: ${d.faixa}`,
    d.dor && `Mensagem: ${d.dor}`,
  ].filter(Boolean).join("\n").slice(0, MENSAGEM_LIMITE);
}

/** Aviso no WhatsApp do consultor (vai só para o número dele, ADMIN_WHATSAPP_NUMBER). */
export function textoAvisoSite(d, { id, novo, ate }) {
  return [
    novo ? "🌐 *Novo lead pelo site*" : "🌐 *Novo pedido pelo site (cliente já tinha card)*",
    `${d.nome} · ${d.empresa}`,
    `📞 ${formatarTelefone(d.telefone)}`,
    `✉️ ${d.email}`,
    `Prefere: ${d.contato}, ${d.horario.toLowerCase()}`,
    d.origem && `Página: ${d.origem}`,
    "",
    `Card #${id} · ligar até ${dataHoraCurta(ate).slice(6)} (prometido: resposta em até 1 hora).`,
  ].filter((l) => l !== null && l !== undefined && l !== false).join("\n");
}

/**
 * Grava o lead do site. @returns {Promise<{ id: number, novo: boolean, avisado: boolean }>}
 * @param {{ agora?: Date, enviar?: Function, adminNumero?: string }} [opcoes]
 */
export async function receberLeadSite(db, entrada, { agora = new Date(), enviar, adminNumero = process.env.ADMIN_WHATSAPP_NUMBER } = {}) {
  const r = validarLeadSite(entrada);
  if (r.erros) throw new ErroLeads(Object.values(r.erros)[0], 400, { erros: r.erros });
  const d = r.dados;
  const ate = new Date(agora.getTime() + PRAZO_RESPOSTA_MS);
  const proximo = paraBanco(ate);
  const nota = observacaoDoSite(d, agora);

  const existente = await db.execute({
    sql: "SELECT id, status_kanban, perdido_em, observacoes FROM oportunidades WHERE phone_number = ? ORDER BY id DESC LIMIT 1",
    args: [d.telefone],
  });

  let id;
  let novo;
  if (existente.rows.length) {
    const card = existente.rows[0];
    id = Number(card.id);
    novo = false;
    // Pedido novo no topo; o campo segue o limite da ficha (MENSAGEM_LIMITE), então o texto mais antigo é o que sai.
    const observacoes = limparTexto([nota, card.observacoes].filter(Boolean).join("\n\n"), MENSAGEM_LIMITE, { manterLinhas: true });
    const ativo = !card.perdido_em && card.status_kanban !== FASE_SEM_PERFIL;
    await db.execute({
      sql: ativo
        ? "UPDATE oportunidades SET observacoes = ?, proximo_contato_em = ? WHERE id = ?"
        : "UPDATE oportunidades SET observacoes = ? WHERE id = ?",
      args: ativo ? [observacoes, proximo, id] : [observacoes, id],
    });
  } else {
    const [, , inserido] = await db.batch(
      [
        {
          sql: `INSERT INTO contatos (phone_number, nome, origem, status_relacionamento, triagem) VALUES (?, ?, 'site', ?, 'comercial')
                ON CONFLICT (phone_number) DO UPDATE SET nome = COALESCE(contatos.nome, excluded.nome),
                  origem = COALESCE(contatos.origem, excluded.origem), triagem = COALESCE(contatos.triagem, excluded.triagem),
                  updated_at = CURRENT_TIMESTAMP`,
          args: [d.telefone, d.nome, MODO_HUMANO],
        },
        { sql: "UPDATE contatos SET status_relacionamento = ? WHERE phone_number = ?", args: [MODO_HUMANO, d.telefone] },
        {
          sql: `INSERT INTO oportunidades (phone_number, whatsapp_contato, nome_ou_razao_social, nome_contato, email_contato,
                  observacoes, proximo_contato_em, origem_card, status_kanban)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Contato Recebido') RETURNING id`,
          args: [d.telefone, d.telefone, d.empresa, d.nome, d.email, nota, proximo, ORIGEM_CARD_SITE],
        },
        // Diagnóstico do bot aguardando SIM para o mesmo telefone: o card agora existe, então a pendência é ligada a ele
        // (um SIM depois não cria um segundo card).
        {
          sql: `UPDATE aprovacoes_pendentes SET status = 'aprovado', decidido_em = CURRENT_TIMESTAMP, oportunidade_id = last_insert_rowid()
                WHERE phone_number = ? AND status = 'aguardando'`,
          args: [d.telefone],
        },
      ],
      "write",
    );
    id = Number(inserido.rows[0].id);
    novo = true;
  }

  let avisado = false;
  try {
    if (!adminNumero) throw new Error("ADMIN_WHATSAPP_NUMBER não configurado.");
    const envio = enviar ?? (await import("./whatsappService.js")).enviarMensagemWhatsApp;
    await envio(chatIdDoTelefone(adminNumero), textoAvisoSite(d, { id, novo, ate }), {
      idempotencyKey: `lead-site-${id}-${agora.getTime()}`,
    });
    avisado = true;
  } catch (e) {
    // Só a mensagem técnica e o telefone mascarado: nunca os dados do lead.
    console.error(`[lead-site] aviso ao consultor falhou (card #${id}, ${mascarar(d.telefone)}): ${e?.message ?? e}`);
  }
  return { id, novo, avisado };
}
