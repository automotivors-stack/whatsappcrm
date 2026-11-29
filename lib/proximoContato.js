// Próximo contato do card (decisão do consultor, 29/11/2026). Compartilhado entre servidor e tela.
// Guardado em UTC ("AAAA-MM-DD HH:MM:SS"); digitado e mostrado no horário de Brasília (lib/agenda.js).
// Marcador do card: verde = agendado para depois de hoje; amarelo = hoje, antes do horário; vermelho = passou do
// horário sem novo contato registrado; cinza = sem data (card que veio do bot ou anterior à regra).

import { FUSO_BRASILIA_MIN, brasiliaParaDate, doBanco, paraBanco } from "./agenda.js";

export const ESTADOS_CONTATO = {
  atrasado: { cor: "vermelho", ordem: 0 },
  sem_data: { cor: "cinza", ordem: 1 },
  hoje: { cor: "amarelo", ordem: 2 },
  agendado: { cor: "verde", ordem: 3 },
};

const DIA_MS = 86_400_000;
const diaBrasilia = (data) => Math.floor((data.getTime() + FUSO_BRASILIA_MIN * 60_000) / DIA_MS);
const doisDigitos = (n) => String(n).padStart(2, "0");

/** Date → "DD/MM HH:MM" em Brasília. */
export function dataHoraCurta(data) {
  const b = new Date(data.getTime() + FUSO_BRASILIA_MIN * 60_000);
  return `${doisDigitos(b.getUTCDate())}/${doisDigitos(b.getUTCMonth() + 1)} ${doisDigitos(b.getUTCHours())}:${doisDigitos(b.getUTCMinutes())}`;
}
const horaCurta = (data) => dataHoraCurta(data).slice(6);

/** Valor do banco → "AAAA-MM-DDTHH:MM" em Brasília (para o campo datetime-local). */
export function paraCampoBrasilia(valorBanco) {
  if (!valorBanco) return "";
  const b = new Date(doBanco(valorBanco).getTime() + FUSO_BRASILIA_MIN * 60_000);
  return b.toISOString().slice(0, 16);
}

/**
 * Texto digitado (Brasília) → valor do banco, exigindo data futura.
 * @returns {{ valor: string } | { erro: string }}
 */
export function lerProximoContato(texto, agora = new Date()) {
  const data = brasiliaParaDate(String(texto ?? "").trim());
  if (!data) return { erro: "Informe a data e o horário do próximo contato." };
  if (data.getTime() <= agora.getTime()) return { erro: "O próximo contato precisa ser numa data e horário futuros." };
  if (data.getTime() - agora.getTime() > 3 * 365 * DIA_MS) return { erro: "Próximo contato muito distante (máximo 3 anos)." };
  return { valor: paraBanco(data) };
}

/**
 * Estado do marcador e o texto curto que acompanha a cor (o estado nunca é só cor).
 * @returns {{ estado: "atrasado"|"sem_data"|"hoje"|"agendado", cor: string, rotulo: string }}
 */
export function estadoContato(valorBanco, agora = new Date()) {
  if (!valorBanco) return { estado: "sem_data", cor: "cinza", rotulo: "Definir contato" };
  const data = doBanco(valorBanco);
  if (data.getTime() <= agora.getTime()) {
    const dias = diaBrasilia(agora) - diaBrasilia(data);
    const rotulo = dias <= 0 ? `Atrasado desde ${horaCurta(data)}` : `Atrasado ${dias} dia${dias > 1 ? "s" : ""}`;
    return { estado: "atrasado", cor: "vermelho", rotulo };
  }
  if (diaBrasilia(data) === diaBrasilia(agora)) return { estado: "hoje", cor: "amarelo", rotulo: `Hoje ${horaCurta(data)}` };
  return { estado: "agendado", cor: "verde", rotulo: dataHoraCurta(data) };
}

/** Ordem dentro da fase: atrasados (o mais antigo primeiro), sem data, hoje e agendados (o mais próximo primeiro). */
export function compararUrgencia(a, b, agora = new Date()) {
  const ea = ESTADOS_CONTATO[estadoContato(a.proximo_contato_em, agora).estado].ordem;
  const eb = ESTADOS_CONTATO[estadoContato(b.proximo_contato_em, agora).estado].ordem;
  if (ea !== eb) return ea - eb;
  const ta = a.proximo_contato_em ? doBanco(a.proximo_contato_em).getTime() : 0;
  const tb = b.proximo_contato_em ? doBanco(b.proximo_contato_em).getTime() : 0;
  return ta - tb || Number(b.id) - Number(a.id);
}
