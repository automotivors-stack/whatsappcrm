// Contatos do dia (decisão do consultor, 29/11/2026): os de hoje e os atrasados, para o quadro em forma de cédula no
// Kanban e para o aviso diário no WhatsApp do consultor (Cron da Vercel às 8h de Brasília). Ficam de fora os perdidos,
// os de "Sem perfil" e os cards sem data.

import { FUSO_BRASILIA_MIN, paraBanco } from "../lib/agenda.js";
import { FASE_SEM_PERFIL } from "../lib/kanban.js";
import { dataHoraCurta } from "../lib/proximoContato.js";
import { chatIdDoTelefone, formatarTelefone } from "../lib/telefone.js";
import { doBanco } from "../lib/agenda.js";

const DIA_MS = 86_400_000;
const LIMITE_POR_GRUPO = 30;

/** Primeiro instante do dia seguinte (Brasília), em UTC. */
export function fimDoDiaBrasilia(agora) {
  const deslocado = agora.getTime() + FUSO_BRASILIA_MIN * 60_000;
  return new Date((Math.floor(deslocado / DIA_MS) + 1) * DIA_MS - FUSO_BRASILIA_MIN * 60_000);
}

/** @returns {Promise<{ atrasados: object[], hoje: object[] }>} cada item: id, empresa, contato, telefone, proximo_contato_em */
export async function contatosDoDia(db, agora = new Date()) {
  const { rows } = await db.execute({
    sql: `SELECT o.id, o.nome_ou_razao_social, o.nome_contato, c.nome AS nome_perfil, o.whatsapp_contato, o.phone_number,
                 o.proximo_contato_em
          FROM oportunidades o LEFT JOIN contatos c ON c.phone_number = o.phone_number
          WHERE o.perdido_em IS NULL AND o.status_kanban <> ? AND o.proximo_contato_em IS NOT NULL AND o.proximo_contato_em < ?
          ORDER BY o.proximo_contato_em, o.id`,
    args: [FASE_SEM_PERFIL, paraBanco(fimDoDiaBrasilia(agora))],
  });
  const itens = rows.map((r) => ({
    id: Number(r.id),
    empresa: r.nome_ou_razao_social ?? "Sem nome",
    contato: r.nome_contato ?? r.nome_perfil ?? null,
    telefone: r.whatsapp_contato ?? r.phone_number ?? null,
    proximo_contato_em: r.proximo_contato_em,
  }));
  const agoraBanco = paraBanco(agora);
  return {
    atrasados: itens.filter((i) => i.proximo_contato_em <= agoraBanco),
    hoje: itens.filter((i) => i.proximo_contato_em > agoraBanco),
  };
}

const linha = (i, quando) => {
  const partes = [`• ${quando} *${i.empresa}*`];
  if (i.contato) partes.push(` (${i.contato})`);
  if (i.telefone) partes.push(` ${formatarTelefone(i.telefone)}`);
  return partes.join("").replace(/\s+/g, " ").slice(0, 200);
};

function grupo(titulo, itens, quando) {
  if (!itens.length) return [];
  const mostrados = itens.slice(0, LIMITE_POR_GRUPO).map((i) => linha(i, quando(i)));
  if (itens.length > LIMITE_POR_GRUPO) mostrados.push(`…e mais ${itens.length - LIMITE_POR_GRUPO}. Veja no Kanban.`);
  return ["", `${titulo} (${itens.length})`, ...mostrados];
}

/** Texto do aviso diário. null quando não há nada para hoje nem atrasado. */
export function textoLembrete({ atrasados, hoje }, agora = new Date()) {
  if (!atrasados.length && !hoje.length) return null;
  const dia = dataHoraCurta(agora).slice(0, 5);
  return [
    `☀️ *Bom dia! Contatos de hoje, ${dia}*`,
    ...grupo("🔴 *Atrasados*", atrasados, (i) => dataHoraCurta(doBanco(i.proximo_contato_em))),
    ...grupo("🟡 *Para hoje*", hoje, (i) => dataHoraCurta(doBanco(i.proximo_contato_em)).slice(6)),
    "",
    "Depois de falar com o cliente, registre o contato na ficha do card (Kanban) e marque o próximo.",
  ].join("\n");
}

/** Manda o aviso no WhatsApp do consultor. Sem nada para o dia, não manda. */
export async function enviarLembreteDiario(db, { enviar, adminNumero = process.env.ADMIN_WHATSAPP_NUMBER, agora = new Date() } = {}) {
  const lista = await contatosDoDia(db, agora);
  const texto = textoLembrete(lista, agora);
  const resumo = { atrasados: lista.atrasados.length, hoje: lista.hoje.length, enviado: false };
  if (!texto) return resumo;
  if (!adminNumero) throw new Error("ADMIN_WHATSAPP_NUMBER não configurado.");
  const envio = enviar ?? (await import("./whatsappService.js")).enviarMensagemWhatsApp;
  const dia = paraBanco(agora).slice(0, 10);
  await envio(chatIdDoTelefone(adminNumero), texto, { idempotencyKey: `lembrete-contatos-${dia}` });
  return { ...resumo, enviado: true };
}
