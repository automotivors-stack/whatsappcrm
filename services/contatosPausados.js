// Contatos com a IA pausada (modo humano). A IA pausa sozinha quando falha (processarMensagem.js) ou
// quando o diagnóstico termina; o consultor também pausa pela ficha. Aqui o consultor vê todos,
// inclusive os que ainda não têm card no Kanban, e reativa a IA (regra 2: só o consultor troca o modo).

import { mascarar, normalizarTelefoneBR } from "../lib/telefone.js";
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
  return rows.map((r) => ({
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
  const r = await db.execute({
    sql: `UPDATE contatos SET status_relacionamento = ?, updated_at = CURRENT_TIMESTAMP
          WHERE phone_number = ? AND status_relacionamento = ?`,
    args: [MODO_IA, telefone, MODO_HUMANO],
  });
  if (r.rowsAffected === 0) throw new ErroLeads("Contato não encontrado ou já está com a IA ativa.", 404);
  console.info(`[contatos] IA reativada para ${mascarar(telefone)}`);
  return { telefone, status_relacionamento: MODO_IA };
}
