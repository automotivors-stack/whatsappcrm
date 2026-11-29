// Compromissos do card (agenda, caminho simples): criar, listar, cancelar e montar o link/arquivo para a agenda.

import { arquivoIcs, brasiliaParaDate, linkGoogleAgenda, paraBanco } from "../lib/agenda.js";
import { MENSAGEM_LIMITE, limparTexto } from "../lib/textoLivre.js";
import { ErroLeads, validarId } from "./leads.js";

export const DURACOES = [15, 30, 45, 60, 90, 120];

/** Texto que vai na descrição do evento: quem é o cliente e como falar com ele. */
function descricaoDoEvento(c) {
  return [
    c.nome_ou_razao_social && `Cliente: ${c.nome_ou_razao_social}`,
    c.nome_contato && `Contato: ${c.nome_contato}`,
    c.whatsapp && `WhatsApp: +${c.whatsapp}`,
    c.email && `E-mail: ${c.email}`,
    c.notas && `\n${c.notas}`,
  ].filter(Boolean).join("\n");
}

function paraObjeto(r) {
  const c = {
    id: Number(r.id),
    oportunidade_id: Number(r.oportunidade_id),
    titulo: r.titulo,
    inicio: r.inicio,
    duracao_min: Number(r.duracao_min),
    local: r.local,
    notas: r.notas,
    cancelado_em: r.cancelado_em,
    created_at: r.created_at,
  };
  const dados = { ...c, descricao: descricaoDoEvento({ ...r, notas: r.notas }) };
  c.link_google = linkGoogleAgenda(dados);
  return c;
}

const SELECT = `SELECT c.*, o.nome_ou_razao_social, o.nome_contato, COALESCE(o.whatsapp_contato, o.phone_number) AS whatsapp,
                  o.email_contato AS email
                FROM compromissos c JOIN oportunidades o ON o.id = c.oportunidade_id`;

export function validarCompromisso(entrada) {
  if (!entrada || typeof entrada !== "object") throw new ErroLeads("Formulário inválido.", 400);
  const titulo = limparTexto(entrada.titulo, 120);
  if (titulo.length < 2) throw new ErroLeads("Informe o assunto do compromisso.", 400);
  const inicio = brasiliaParaDate(entrada.inicio);
  if (!inicio) throw new ErroLeads("Informe data e hora válidas.", 400);
  const duracao = Number(entrada.duracao_min ?? 30);
  if (!DURACOES.includes(duracao)) throw new ErroLeads("Duração inválida.", 400);
  return {
    titulo,
    inicio: paraBanco(inicio),
    duracao_min: duracao,
    local: limparTexto(entrada.local, 200) || null,
    notas: limparTexto(entrada.notas, MENSAGEM_LIMITE, { manterLinhas: true }) || null,
  };
}

export async function criarCompromisso(db, oportunidadeId, entrada) {
  const id = validarId(oportunidadeId);
  const d = validarCompromisso(entrada);
  const existe = await db.execute({ sql: "SELECT 1 FROM oportunidades WHERE id = ?", args: [id] });
  if (!existe.rows.length) throw new ErroLeads("Oportunidade não encontrada", 404);
  const r = await db.execute({
    sql: `INSERT INTO compromissos (oportunidade_id, titulo, inicio, duracao_min, local, notas) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    args: [id, d.titulo, d.inicio, d.duracao_min, d.local, d.notas],
  });
  return obterCompromisso(db, Number(r.rows[0].id));
}

export async function obterCompromisso(db, id) {
  const { rows } = await db.execute({ sql: `${SELECT} WHERE c.id = ?`, args: [validarId(id)] });
  if (!rows.length) throw new ErroLeads("Compromisso não encontrado", 404);
  return paraObjeto(rows[0]);
}

/** Compromissos do card: os não cancelados, do mais próximo ao mais distante. */
export async function listarCompromissos(db, oportunidadeId) {
  const { rows } = await db.execute({
    sql: `${SELECT} WHERE c.oportunidade_id = ? AND c.cancelado_em IS NULL ORDER BY c.inicio, c.id`,
    args: [validarId(oportunidadeId)],
  });
  return rows.map(paraObjeto);
}

export async function cancelarCompromisso(db, id) {
  const r = await db.execute({
    sql: "UPDATE compromissos SET cancelado_em = CURRENT_TIMESTAMP WHERE id = ? AND cancelado_em IS NULL",
    args: [validarId(id)],
  });
  if (r.rowsAffected === 0) throw new ErroLeads("Compromisso não encontrado ou já cancelado.", 404);
  return { id: Number(id) };
}

/** Conteúdo do arquivo .ics do compromisso. */
export async function icsDoCompromisso(db, id) {
  const { rows } = await db.execute({ sql: `${SELECT} WHERE c.id = ?`, args: [validarId(id)] });
  if (!rows.length) throw new ErroLeads("Compromisso não encontrado", 404);
  const r = rows[0];
  return arquivoIcs({
    id: Number(r.id), titulo: r.titulo, inicio: r.inicio, duracao_min: Number(r.duracao_min), local: r.local,
    descricao: descricaoDoEvento(r),
  });
}
