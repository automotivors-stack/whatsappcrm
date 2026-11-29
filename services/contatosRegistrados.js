// Histórico de contatos do card (decisão do consultor, 29/11/2026): cada contato feito fica registrado no card, com o
// canal, uma anotação e a data do próximo contato (obrigatória e futura). Registrar um contato tira o card do
// vermelho/amarelo. Uso interno: nunca vai para a área do cliente (fica fora de interacoes_cliente).

import { lerProximoContato } from "../lib/proximoContato.js";
import { FASE_SEM_PERFIL } from "../lib/kanban.js";
import { MENSAGEM_LIMITE, limparTexto } from "../lib/textoLivre.js";
import { ErroLeads, validarId } from "./leads.js";

export const CANAIS_CONTATO = [
  { id: "ligacao", rotulo: "Ligação" },
  { id: "whatsapp", rotulo: "WhatsApp" },
  { id: "email", rotulo: "E-mail" },
  { id: "reuniao", rotulo: "Reunião" },
  { id: "outro", rotulo: "Outro" },
];
const IDS_CANAIS = CANAIS_CONTATO.map((c) => c.id);

const paraRegistro = (r) => ({
  id: Number(r.id), oportunidade_id: Number(r.oportunidade_id), canal: r.canal, anotacao: r.anotacao,
  proximo_contato_em: r.proximo_contato_em, created_at: r.created_at,
});

export async function listarContatosRegistrados(db, idCard) {
  const id = validarId(idCard);
  const { rows } = await db.execute({
    sql: `SELECT id, oportunidade_id, canal, anotacao, proximo_contato_em, created_at FROM contatos_registrados
          WHERE oportunidade_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`,
    args: [id],
  });
  return rows.map(paraRegistro);
}

/**
 * @param {{ canal: string, anotacao?: string, proximo_contato_em: string }} entrada  data em Brasília "AAAA-MM-DDTHH:MM"
 * @returns {Promise<{ registro: object, proximo_contato_em: string }>}
 */
export async function registrarContato(db, idCard, entrada, agora = new Date()) {
  const id = validarId(idCard);
  if (!entrada || typeof entrada !== "object") throw new ErroLeads("Corpo inválido.", 400);
  if (!IDS_CANAIS.includes(entrada.canal)) throw new ErroLeads("Escolha como foi o contato.", 400);
  const anotacao = limparTexto(entrada.anotacao, MENSAGEM_LIMITE, { manterLinhas: true }) || null;
  const proximo = lerProximoContato(entrada.proximo_contato_em, agora);
  if (proximo.erro) throw new ErroLeads(proximo.erro, 400);

  const card = await db.execute({ sql: "SELECT status_kanban, perdido_em FROM oportunidades WHERE id = ?", args: [id] });
  if (!card.rows.length) throw new ErroLeads("Oportunidade não encontrada", 404);
  if (card.rows[0].perdido_em) throw new ErroLeads("Cliente perdido: reabra o card para registrar contatos.", 400);
  if (card.rows[0].status_kanban === FASE_SEM_PERFIL) throw new ErroLeads("Card em \"Sem perfil\": mova para outra fase antes.", 400);

  const [ins] = await db.batch(
    [
      {
        sql: `INSERT INTO contatos_registrados (oportunidade_id, canal, anotacao, proximo_contato_em) VALUES (?, ?, ?, ?)
              RETURNING id, oportunidade_id, canal, anotacao, proximo_contato_em, created_at`,
        args: [id, entrada.canal, anotacao, proximo.valor],
      },
      { sql: "UPDATE oportunidades SET proximo_contato_em = ? WHERE id = ?", args: [proximo.valor, id] },
    ],
    "write",
  );
  return { registro: paraRegistro(ins.rows[0]), proximo_contato_em: proximo.valor };
}
