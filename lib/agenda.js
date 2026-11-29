// Agenda do card, caminho simples (decisão do consultor, 29/11/2026): o compromisso fica no CRM e vai para a agenda
// do consultor por um link do Google Agenda já preenchido ou por um arquivo .ics (Outlook, Apple, Google).
// Não há sincronização de volta: mudar o evento na agenda não muda o CRM.
// Horários: o consultor digita no horário de Brasília (UTC-3, sem horário de verão desde 2019); guardamos em UTC.

export const FUSO_BRASILIA_MIN = -180;

/** "AAAA-MM-DDTHH:MM" (Brasília) → Date (instante UTC) ou null. */
export function brasiliaParaDate(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(texto ?? ""));
  if (!m) return null;
  const [, a, me, d, h, mi] = m.map(Number);
  const data = new Date(Date.UTC(a, me - 1, d, h, mi) - FUSO_BRASILIA_MIN * 60_000);
  // Rejeita datas impossíveis (31/02 etc.): o Date "rola" para o mês seguinte.
  const volta = new Date(data.getTime() + FUSO_BRASILIA_MIN * 60_000);
  if (volta.getUTCFullYear() !== a || volta.getUTCMonth() !== me - 1 || volta.getUTCDate() !== d) return null;
  return data;
}

/** Date → "AAAA-MM-DD HH:MM:SS" (UTC), formato do banco. */
export const paraBanco = (data) => data.toISOString().slice(0, 19).replace("T", " ");

/** "AAAA-MM-DD HH:MM:SS" (UTC, do banco) → Date. */
export const doBanco = (texto) => new Date(`${String(texto).replace(" ", "T")}Z`);

/** Date → "AAAAMMDDTHHMMSSZ" (formato do Google Agenda e do iCalendar). */
export const carimboUTC = (data) => data.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Link do Google Agenda com o evento já preenchido (o consultor confere e salva na própria conta). */
export function linkGoogleAgenda({ titulo, inicio, duracao_min, local, descricao }) {
  const ini = doBanco(inicio);
  const fim = new Date(ini.getTime() + duracao_min * 60_000);
  const q = new URLSearchParams({ action: "TEMPLATE", text: titulo, dates: `${carimboUTC(ini)}/${carimboUTC(fim)}`, ctz: "America/Sao_Paulo" });
  if (descricao) q.set("details", descricao);
  if (local) q.set("location", local);
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Escapa texto para o iCalendar (RFC 5545): barra, ponto e vírgula, vírgula e quebras de linha. */
export const escaparIcs = (t) => String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Quebra linhas longas do iCalendar em 75 octetos (aprox. por caractere; linhas seguintes começam com espaço). */
function dobrar(linha) {
  const partes = [];
  let resto = linha;
  while (resto.length > 74) {
    partes.push(resto.slice(0, 74));
    resto = ` ${resto.slice(74)}`;
  }
  partes.push(resto);
  return partes.join("\r\n");
}

/** Arquivo .ics de um compromisso. */
export function arquivoIcs({ id, titulo, inicio, duracao_min, local, descricao, criado = new Date() }) {
  const ini = doBanco(inicio);
  const fim = new Date(ini.getTime() + duracao_min * 60_000);
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lets Touch Base//CRM//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:compromisso-${id}@letstouchbase`,
    `DTSTAMP:${carimboUTC(criado)}`,
    `DTSTART:${carimboUTC(ini)}`,
    `DTEND:${carimboUTC(fim)}`,
    `SUMMARY:${escaparIcs(titulo)}`,
    ...(descricao ? [`DESCRIPTION:${escaparIcs(descricao)}`] : []),
    ...(local ? [`LOCATION:${escaparIcs(local)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${linhas.map(dobrar).join("\r\n")}\r\n`;
}
