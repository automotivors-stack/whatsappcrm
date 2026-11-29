// Agenda do card (caminho simples): horário de Brasília → UTC, link do Google Agenda, arquivo .ics, CRUD.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { brasiliaParaDate, paraBanco, linkGoogleAgenda, arquivoIcs, escaparIcs } = await import("../lib/agenda.js");
const { criarCompromisso, listarCompromissos, cancelarCompromisso, icsDoCompromisso } = await import("../services/compromissos.js");

let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-agenda-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("horário de Brasília vira UTC (+3h); datas impossíveis são recusadas", () => {
  assert.equal(paraBanco(brasiliaParaDate("2026-12-01T10:00")), "2026-12-01 13:00:00");
  assert.equal(paraBanco(brasiliaParaDate("2026-12-31T22:30")), "2027-01-01 01:30:00");
  assert.equal(brasiliaParaDate("2026-02-31T10:00"), null);
  assert.equal(brasiliaParaDate("amanhã"), null);
});

test("link do Google Agenda com título, horário UTC, duração e local", () => {
  const url = new URL(linkGoogleAgenda({ titulo: "Reunião & proposta", inicio: "2026-12-01 13:00:00", duracao_min: 45, local: "Google Meet", descricao: "Cliente: X" }));
  assert.equal(url.hostname, "calendar.google.com");
  assert.equal(url.searchParams.get("text"), "Reunião & proposta");
  assert.equal(url.searchParams.get("dates"), "20261201T130000Z/20261201T134500Z");
  assert.equal(url.searchParams.get("location"), "Google Meet");
  assert.equal(url.searchParams.get("details"), "Cliente: X");
});

test("arquivo .ics válido: CRLF, escapes e linhas dobradas", () => {
  assert.equal(escaparIcs("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
  const ics = arquivoIcs({ id: 7, titulo: "Reunião, com vírgula", inicio: "2026-12-01 13:00:00", duracao_min: 30, descricao: "x".repeat(200), criado: new Date("2026-11-29T10:00:00Z") });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.match(ics, /DTSTART:20261201T130000Z\r\nDTEND:20261201T133000Z/);
  assert.match(ics, /SUMMARY:Reunião\\, com vírgula/);
  assert.match(ics, /UID:compromisso-7@letstouchbase/);
  for (const linha of ics.split("\r\n")) assert.ok(linha.length <= 75, `linha longa: ${linha.length}`);
});

test("criar, listar (ordem por data), cancelar e gerar .ics do compromisso", async () => {
  const op = await db.execute("INSERT INTO oportunidades (nome_ou_razao_social, nome_contato, whatsapp_contato, status_kanban) VALUES ('[EXEMPLO] Loja', '[EXEMPLO] Ana', '5500900000001', 'Interessado') RETURNING id");
  const id = Number(op.rows[0].id);
  await assert.rejects(criarCompromisso(db, id, { titulo: "x", inicio: "2026-12-01T10:00" }), /assunto/);
  await assert.rejects(criarCompromisso(db, id, { titulo: "Reunião", inicio: "" }), /data e hora/);
  await assert.rejects(criarCompromisso(db, id, { titulo: "Reunião", inicio: "2026-12-01T10:00", duracao_min: 7 }), /Duração/);
  await assert.rejects(criarCompromisso(db, 999, { titulo: "Reunião", inicio: "2026-12-01T10:00" }), (e) => e.status === 404);

  const b = await criarCompromisso(db, id, { titulo: "Retorno", inicio: "2026-12-05T15:00", duracao_min: 60 });
  const a = await criarCompromisso(db, id, { titulo: "Apresentação", inicio: "2026-12-01T10:00", local: "Meet" });
  assert.equal(a.inicio, "2026-12-01 13:00:00");
  assert.match(a.link_google, /dates=20261201T130000Z%2F20261201T133000Z/);
  assert.match(new URL(a.link_google).searchParams.get("details"), /Cliente: \[EXEMPLO\] Loja\nContato: \[EXEMPLO\] Ana\nWhatsApp: \+5500900000001/);
  assert.deepEqual((await listarCompromissos(db, id)).map((c) => c.titulo), ["Apresentação", "Retorno"]);

  const ics = (await icsDoCompromisso(db, b.id)).replace(/\r\n /g, ""); // desfaz a dobra de linhas longas
  assert.match(ics, /DTSTART:20261205T180000Z\r\nDTEND:20261205T190000Z/);
  assert.match(ics, /WhatsApp: \+5500900000001/);

  await cancelarCompromisso(db, a.id);
  assert.deepEqual((await listarCompromissos(db, id)).map((c) => c.titulo), ["Retorno"]);
  await assert.rejects(cancelarCompromisso(db, a.id), (e) => e.status === 404);
});
