// Modo "só abordagem" (08/12/2026): o bot manda só a mensagem de abordagem e passa para o consultor.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { processarEventoOpenWA, modoSoAbordagem } = await import("../services/processarMensagem.js");
const { MENSAGEM_BOAS_VINDAS } = await import("../services/triagem.js");
const { mensagemDiagnostico } = await import("../content/diagnostico.js");

const ADMIN = "5511932070000";
const LEAD = "5511974880000";
let pasta, db, enviados, seq, chamadasIA;

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-abordagem-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
  enviados = []; seq = 0; chamadasIA = 0;
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

const ctx = () => ({
  db, adminNumero: ADMIN, soAbordagem: true,
  enviar: async (chatId, texto) => { enviados.push({ chatId, texto }); return { messageId: "m" }; },
  agente: async () => { chamadasIA += 1; return { texto: "resposta da IA" }; },
});
const msg = (texto, de = LEAD) => ({
  event: "message.received",
  data: { id: `a${++seq}`, from: `${de}@c.us`, body: texto, type: "text", fromMe: false, isGroup: false, kind: "individual" },
});
const contato = async () => (await db.execute({ sql: "SELECT * FROM contatos WHERE phone_number = ?", args: [LEAD] })).rows[0];
const paraLead = () => enviados.filter((e) => e.chatId === `${LEAD}@c.us`).map((e) => e.texto);
const paraConsultor = () => enviados.filter((e) => e.chatId === `${ADMIN}@c.us`).map((e) => e.texto);

test("ligado por padrão; só BOT_SO_ABORDAGEM=false desliga", () => {
  assert.equal(modoSoAbordagem({}), true);
  assert.equal(modoSoAbordagem({ BOT_SO_ABORDAGEM: "" }), true);
  assert.equal(modoSoAbordagem({ BOT_SO_ABORDAGEM: "true" }), true);
  assert.equal(modoSoAbordagem({ BOT_SO_ABORDAGEM: "false" }), false);
  assert.equal(modoSoAbordagem({ BOT_SO_ABORDAGEM: " FALSE " }), false);
});

test("primeira mensagem: só a abordagem, bot pausado, consultor avisado, sem IA", async () => {
  const r = await processarEventoOpenWA(ctx(), msg("Boa tarde"));
  assert.equal(r.acao, "abordado");
  assert.deepEqual(paraLead(), [MENSAGEM_BOAS_VINDAS]);
  assert.equal(paraConsultor().length, 1);
  assert.match(paraConsultor()[0], /recebeu a mensagem de abordagem/);
  assert.match(paraConsultor()[0], /Boa tarde/);
  const c = await contato();
  assert.equal(c.status_relacionamento, "pausado_humano");
  assert.equal(chamadasIA, 0);
  // A resposta da pessoa fica só no histórico: nada sai para ela nem para o consultor.
  const r2 = await processarEventoOpenWA(ctx(), msg("3"));
  assert.equal(r2.acao, "salvo_pausado");
  assert.equal(paraLead().length, 1);
  assert.equal(paraConsultor().length, 1);
  assert.equal(chamadasIA, 0);
  assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM oportunidades")).rows[0].n), 0);
});

test("quem vem do site também recebe só a abordagem", async () => {
  await processarEventoOpenWA(ctx(), msg(mensagemDiagnostico({ nome: "Ana", empresa: "Loja X" })));
  assert.deepEqual(paraLead(), [MENSAGEM_BOAS_VINDAS]);
  assert.equal(chamadasIA, 0);
});

test("contato que já tinha recebido a abordagem (reativado) não recebe de novo: só passa ao consultor", async () => {
  await processarEventoOpenWA(ctx(), msg("Oi"));
  await db.execute({ sql: "UPDATE contatos SET status_relacionamento = 'novo_lead' WHERE phone_number = ?", args: [LEAD] });
  const r = await processarEventoOpenWA(ctx(), msg("Olá de novo"));
  assert.equal(r.acao, "encaminhado");
  assert.equal(paraLead().length, 1);
  assert.equal(paraConsultor().length, 2);
  assert.equal((await contato()).status_relacionamento, "pausado_humano");
});

test("contato pausado (família, amigos) não recebe a abordagem", async () => {
  await db.execute({ sql: "INSERT INTO contatos (phone_number, status_relacionamento) VALUES (?, 'pausado_humano')", args: [LEAD] });
  const r = await processarEventoOpenWA(ctx(), msg("Oi"));
  assert.equal(r.acao, "salvo_pausado");
  assert.equal(enviados.length, 0);
});

test("o consultor continua decidindo pelo WhatsApp dele (não recebe abordagem)", async () => {
  await processarEventoOpenWA(ctx(), msg("ajuda", ADMIN));
  assert.ok(!enviados.some((e) => e.texto === MENSAGEM_BOAS_VINDAS));
});
