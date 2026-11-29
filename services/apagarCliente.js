// Apagar todos os dados de um cliente, a pedido dele (LGPD, direito de eliminação). Aprovado pelo consultor em 29/11/2026.
// O consultor confirma digitando o nome da empresa do card. Apaga, numa transação só, tudo o que está ligado ao card e
// ao telefone dele: cards com o mesmo telefone, agenda, interações, histórico de contatos, diagnósticos, conversa com o
// bot, o contato e as contas da área do cliente vinculadas. Sem volta. O log guarda só o id do card e as contagens.
// Fora do alcance do CRM: a cópia das mensagens no OpenWA (apagada em até 60 dias, MESSAGE_RETENTION_DAYS) e o
// próprio aplicativo do WhatsApp no celular do bot.

import { ErroLeads, validarId } from "./leads.js";

const normalizar = (t) => String(t ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * @param {{ confirmacao: string }} entrada  o nome da empresa, como está no card
 * @returns {Promise<{ apagado: true, itens: Record<string, number> }>}
 */
export async function apagarDadosCliente(db, idCard, entrada) {
  const id = validarId(idCard);
  const { rows } = await db.execute({ sql: "SELECT nome_ou_razao_social, phone_number FROM oportunidades WHERE id = ?", args: [id] });
  if (!rows.length) throw new ErroLeads("Oportunidade não encontrada", 404);
  const nome = rows[0].nome_ou_razao_social ?? "";
  if (!normalizar(nome) || normalizar(entrada?.confirmacao) !== normalizar(nome)) {
    throw new ErroLeads("Para confirmar, digite o nome da empresa exatamente como aparece no card.", 400);
  }
  const telefone = rows[0].phone_number ?? null;

  // Cards a apagar: este e, se houver telefone, os outros com o mesmo telefone.
  const CARDS = "SELECT id FROM oportunidades WHERE id = ?1 OR (?2 IS NOT NULL AND phone_number = ?2)";
  const CONTAS = `SELECT id FROM cliente_usuarios WHERE oportunidade_id IN (${CARDS})`;
  const passos = [
    ["sessoes", `DELETE FROM cliente_sessoes WHERE "userId" IN (${CONTAS})`],
    ["logins", `DELETE FROM cliente_contas WHERE "userId" IN (${CONTAS})`],
    ["contas_area_cliente", `DELETE FROM cliente_usuarios WHERE id IN (${CONTAS})`],
    ["agenda", `DELETE FROM compromissos WHERE oportunidade_id IN (${CARDS})`],
    ["interacoes", `DELETE FROM interacoes_cliente WHERE oportunidade_id IN (${CARDS})`],
    ["historico_contatos", `DELETE FROM contatos_registrados WHERE oportunidade_id IN (${CARDS})`],
    ["diagnosticos", `DELETE FROM aprovacoes_pendentes WHERE oportunidade_id IN (${CARDS}) OR (?2 IS NOT NULL AND phone_number = ?2)`],
    ["cards", `DELETE FROM oportunidades WHERE id IN (${CARDS})`],
    ["mensagens", "DELETE FROM mensagens_historico WHERE ?2 IS NOT NULL AND phone_number = ?2"],
    ["contato", "DELETE FROM contatos WHERE ?2 IS NOT NULL AND phone_number = ?2"],
  ];
  const itens = {};
  const tx = await db.transaction("write");
  try {
    for (const [chave, sql] of passos) itens[chave] = (await tx.execute({ sql, args: [id, telefone] })).rowsAffected;
    await tx.commit();
  } catch (erro) {
    if (!tx.closed) await tx.rollback();
    throw erro;
  } finally {
    tx.close();
  }
  console.info(`[lgpd] dados do card ${id} apagados a pedido: ${JSON.stringify(itens)}`);
  return { apagado: true, itens };
}
