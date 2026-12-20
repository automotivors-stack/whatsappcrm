// Leads do formulário do site (20/12/2026): card direto em "Contato Recebido", próximo contato em 1 hora,
// IA pausada, aviso ao consultor que, se falhar, não perde o lead. Rota protegida pela SITE_LEADS_CHAVE.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { receberLeadSite, validarLeadSite, chaveSiteValida, textoAvisoSite } = await import("../services/leadSite.js");
const { proxy } = await import("../proxy.js");

let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-site-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

const AGORA = new Date("2026-12-20T15:00:00Z"); // 12:00 em Brasília
const LEAD = {
  nome: "[EXEMPLO] Carla", empresa: "[EXEMPLO] Loja Verde", email: "Carla@Exemplo.com", telefone: "11977776666",
  horario: "Tarde", contato: "WhatsApp", origem: "home-hero", estimativa: "R$ 12.000",
};
const avisos = [];
const enviar = async (chatId, texto, opcoes) => { avisos.push({ chatId, texto, opcoes }); };
const opcoes = { agora: AGORA, enviar, adminNumero: "5511900000000" };
beforeEach(() => { avisos.length = 0; });

test("validação: obrigatórios do formulário; horário e forma só das listas do site", () => {
  assert.deepEqual(Object.keys(validarLeadSite({}).erros).sort(), ["contato", "email", "empresa", "horario", "nome", "telefone"]);
  assert.ok(validarLeadSite({ ...LEAD, horario: "Madrugada" }).erros.horario);
  assert.ok(validarLeadSite({ ...LEAD, contato: "Fax" }).erros.contato);
  assert.ok(validarLeadSite({ ...LEAD, email: "x" }).erros.email);
  assert.equal(validarLeadSite(LEAD).dados.telefone, "5511977776666");
  assert.equal(validarLeadSite(LEAD).dados.email, "carla@exemplo.com");
});

test("lead novo: card em Contato Recebido, sem SIM, próximo contato em 1 hora, IA pausada e consultor avisado", async () => {
  const r = await receberLeadSite(db, LEAD, opcoes);
  assert.deepEqual(r, { id: r.id, novo: true, avisado: true });
  const card = (await db.execute({ sql: "SELECT * FROM oportunidades WHERE id = ?", args: [r.id] })).rows[0];
  assert.equal(card.status_kanban, "Contato Recebido");
  assert.equal(card.origem_card, "site");
  assert.equal(card.proximo_contato_em, "2026-12-20 16:00:00");
  assert.equal(card.nome_ou_razao_social, "[EXEMPLO] Loja Verde");
  assert.match(card.observacoes, /Melhor horário: Tarde · Forma de contato: WhatsApp/);
  assert.match(card.observacoes, /Página: home-hero/);
  const contato = (await db.execute({ sql: "SELECT status_relacionamento, origem FROM contatos WHERE phone_number = ?", args: ["5511977776666"] })).rows[0];
  assert.equal(contato.status_relacionamento, "pausado_humano");
  assert.equal(contato.origem, "site");
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM aprovacoes_pendentes")).rows[0].n, 0);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].chatId, "5511900000000@c.us");
  assert.match(avisos[0].texto, /Novo lead pelo site/);
  assert.match(avisos[0].texto, /ligar até 13:00/);
});

test("mesmo telefone de novo: não cria outro card; anota no topo das observações e puxa o contato para 1 hora", async () => {
  const a = await receberLeadSite(db, LEAD, opcoes);
  const depois = new Date(AGORA.getTime() + 86_400_000);
  const b = await receberLeadSite(db, { ...LEAD, horario: "Manhã", telefone: "(11) 97777-6666" }, { ...opcoes, agora: depois });
  assert.equal(b.id, a.id);
  assert.equal(b.novo, false);
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM oportunidades")).rows[0].n, 1);
  const card = (await db.execute({ sql: "SELECT observacoes, proximo_contato_em FROM oportunidades WHERE id = ?", args: [a.id] })).rows[0];
  assert.match(card.observacoes, /^🌐 Formulário do site \(21\/12 12:00\)\nMelhor horário: Manhã/);
  assert.match(card.observacoes, /Melhor horário: Tarde/);
  assert.equal(card.proximo_contato_em, "2026-12-21 16:00:00");
  assert.match(avisos[1].texto, /cliente já tinha card/);
});

test("card perdido: anota o pedido mas não reabre nem muda o próximo contato", async () => {
  const a = await receberLeadSite(db, LEAD, opcoes);
  await db.execute({ sql: "UPDATE oportunidades SET perdido_em = CURRENT_TIMESTAMP, proximo_contato_em = NULL WHERE id = ?", args: [a.id] });
  await receberLeadSite(db, LEAD, opcoes);
  const card = (await db.execute({ sql: "SELECT perdido_em, proximo_contato_em, observacoes FROM oportunidades WHERE id = ?", args: [a.id] })).rows[0];
  assert.ok(card.perdido_em);
  assert.equal(card.proximo_contato_em, null);
  assert.equal((card.observacoes.match(/Formulário do site/g) ?? []).length, 2);
});

test("diagnóstico do bot aguardando SIM: fica ligado ao card do site (um SIM depois não cria outro card)", async () => {
  await db.execute({ sql: "INSERT INTO contatos (phone_number, nome) VALUES (?, ?)", args: ["5511977776666", "[EXEMPLO] Carla"] });
  await db.execute({
    sql: "INSERT INTO aprovacoes_pendentes (phone_number, dados, status) VALUES (?, ?, 'aguardando')",
    args: ["5511977776666", JSON.stringify({ nome_ou_razao_social: "x" })],
  });
  const r = await receberLeadSite(db, LEAD, opcoes);
  const p = (await db.execute("SELECT status, oportunidade_id FROM aprovacoes_pendentes")).rows[0];
  assert.equal(p.status, "aprovado");
  assert.equal(Number(p.oportunidade_id), r.id);
});

test("aviso que falha (ou sem número do consultor) não perde o lead", async () => {
  const original = console.error;
  const logs = [];
  console.error = (m) => logs.push(String(m));
  try {
    const r = await receberLeadSite(db, LEAD, { ...opcoes, enviar: async () => { throw new Error("OpenWA fora"); } });
    assert.equal(r.avisado, false);
    assert.equal((await db.execute("SELECT COUNT(*) AS n FROM oportunidades")).rows[0].n, 1);
    const r2 = await receberLeadSite(db, { ...LEAD, telefone: "21988887777" }, { ...opcoes, adminNumero: "" });
    assert.equal(r2.avisado, false);
  } finally {
    console.error = original;
  }
  assert.ok(logs.every((l) => !l.includes("977776666") && !l.includes("Carla") && !l.includes("Loja")), "log sem dados do lead");
});

test("chave do site: tempo constante, mínimo de 32 caracteres, falha fechada", () => {
  const chave = "k".repeat(32);
  assert.equal(chaveSiteValida(`Bearer ${chave}`, chave), true);
  assert.equal(chaveSiteValida(`Bearer ${chave}x`, chave), false);
  assert.equal(chaveSiteValida(`Bearer ${chave}`, ""), false);
  assert.equal(chaveSiteValida("Bearer curta", "curta"), false);
  assert.equal(chaveSiteValida(undefined, chave), false);
});

test("rota: o proxy deixa passar só o POST; a rota recusa sem a chave e cria o card com ela", async () => {
  const req = (m) => new Request("http://crm.exemplo/api/webhooks/site", { method: m });
  assert.equal(proxy(req("POST")), undefined);
  process.env.CRM_USUARIO ||= "consultor";
  process.env.CRM_SENHA ||= "senha-forte";
  assert.equal(proxy(req("GET"))?.status, 401);

  const { POST } = await import("../app/api/webhooks/site/route.js");
  const chave = "s".repeat(40);
  const chamar = (auth, corpo = LEAD, tipo = "application/json") => POST(new Request("http://crm.exemplo/api/webhooks/site", {
    method: "POST", headers: { "content-type": tipo, ...(auth ? { authorization: auth } : {}), "x-real-ip": "203.0.113.9" },
    body: JSON.stringify(corpo),
  }));
  const antes = process.env.SITE_LEADS_CHAVE;
  const antesAdmin = process.env.ADMIN_WHATSAPP_NUMBER;
  delete process.env.ADMIN_WHATSAPP_NUMBER; // sem número: o aviso falha e o lead fica
  process.env.TURSO_DATABASE_URL = `file:${join(pasta, "rota.db")}`;
  const { getDb } = await import("../lib/db.js");
  await migrar(getDb());
  const original = console.error;
  console.error = () => {};
  try {
    delete process.env.SITE_LEADS_CHAVE;
    assert.equal((await chamar(`Bearer ${chave}`)).status, 503);
    process.env.SITE_LEADS_CHAVE = chave;
    assert.equal((await chamar()).status, 401);
    assert.equal((await chamar("Bearer errada")).status, 401);
    assert.equal((await chamar(`Bearer ${chave}`, LEAD, "text/plain")).status, 415);
    const ruim = await chamar(`Bearer ${chave}`, { ...LEAD, telefone: "1" });
    assert.equal(ruim.status, 400);
    assert.match((await ruim.json()).error, /Telefone/);
    const ok = await chamar(`Bearer ${chave}`);
    assert.equal(ok.status, 201);
    const corpo = await ok.json();
    assert.equal(corpo.novo, true);
    assert.equal(corpo.avisado, false);
    const card = (await getDb().execute({ sql: "SELECT status_kanban FROM oportunidades WHERE id = ?", args: [corpo.id] })).rows[0];
    assert.equal(card.status_kanban, "Contato Recebido");
  } finally {
    console.error = original;
    getDb().close();
    if (antesAdmin !== undefined) process.env.ADMIN_WHATSAPP_NUMBER = antesAdmin;
    if (antes === undefined) delete process.env.SITE_LEADS_CHAVE; else process.env.SITE_LEADS_CHAVE = antes;
  }
});

test("aviso ao consultor traz o essencial", () => {
  const t = textoAvisoSite(validarLeadSite(LEAD).dados, { id: 7, novo: true, ate: new Date(AGORA.getTime() + 3_600_000) });
  assert.match(t, /\(11\) 97777-6666/);
  assert.match(t, /Prefere: WhatsApp, tarde/);
  assert.match(t, /Card #7/);
});
