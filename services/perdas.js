// Cliente perdido: o consultor marca na ficha com um ou mais motivos; "Outros" exige justificativa.
// O card sai do Kanban (lista "Perdidos") e guarda a fase em que estava, para a conversão por fase do Dashboard.
// Reabrir volta o card para a mesma fase.

import { MENSAGEM_LIMITE, limparTexto } from "../lib/textoLivre.js";
import { ErroLeads, validarId } from "./leads.js";
import { MOTIVOS_PERDA } from "../lib/motivosPerda.js";

export { MOTIVOS_PERDA, rotuloMotivo } from "../lib/motivosPerda.js";

const IDS = MOTIVOS_PERDA.map((m) => m.id);

export function validarPerda(entrada) {
  const motivos = Array.isArray(entrada?.motivos) ? [...new Set(entrada.motivos)] : [];
  if (!motivos.length) throw new ErroLeads("Escolha ao menos um motivo da perda.", 400);
  if (motivos.some((m) => !IDS.includes(m))) throw new ErroLeads("Motivo de perda inválido.", 400);
  const justificativa = limparTexto(entrada?.justificativa, MENSAGEM_LIMITE, { manterLinhas: true }) || null;
  if (motivos.includes("outros") && !justificativa) throw new ErroLeads("Com o motivo \"Outros\", escreva a justificativa.", 400);
  return { motivos: IDS.filter((m) => motivos.includes(m)), justificativa };
}

export async function marcarPerdido(db, id, entrada) {
  const oportunidadeId = validarId(id);
  const { motivos, justificativa } = validarPerda(entrada);
  const r = await db.execute({
    sql: `UPDATE oportunidades SET perdido_em = CURRENT_TIMESTAMP, motivos_perda = ?, justificativa_perda = ?,
            fase_ao_perder = status_kanban
          WHERE id = ? AND perdido_em IS NULL`,
    args: [JSON.stringify(motivos), justificativa, oportunidadeId],
  });
  if (r.rowsAffected === 0) {
    const existe = await db.execute({ sql: "SELECT perdido_em FROM oportunidades WHERE id = ?", args: [oportunidadeId] });
    if (!existe.rows.length) throw new ErroLeads("Oportunidade não encontrada", 404);
    throw new ErroLeads("Este cliente já está marcado como perdido.", 409);
  }
  return { id: oportunidadeId, motivos, justificativa };
}

export async function reabrirPerdido(db, id) {
  const oportunidadeId = validarId(id);
  const r = await db.execute({
    sql: `UPDATE oportunidades SET perdido_em = NULL, motivos_perda = NULL, justificativa_perda = NULL, fase_ao_perder = NULL
          WHERE id = ? AND perdido_em IS NOT NULL`,
    args: [oportunidadeId],
  });
  if (r.rowsAffected === 0) throw new ErroLeads("Oportunidade não encontrada ou não está perdida.", 404);
  return { id: oportunidadeId };
}

