// Revisão de segurança de 29/11/2026: teto da IA, apagar dados do cliente (LGPD), limite de avisos de conta nova e
// cabeçalhos de segurança. (O bloqueio de tentativas de senha está em tests/acessoPublico.test.js.)
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { configLimitesIA, cortarMensagem } from "../lib/limitesIA.js";
import { processarEventoOpenWA } from "../services/processarMensagem.js";
import { apagarDadosCliente } from "../services/apagarCliente.js";
import { AVISOS_CONTA_POR_HORA, TEXTO_EXCESSO_CONTAS, avisarContaNova } from "../services/contasClientes.js";
import { CABECALHOS_SEGURANCA } from "../next.config.mjs";

const ADMIN = "5511988887777";
const LEAD = "5500900000001";
let pasta, db, enviados, chamadasIA, seq;
const evento = (corpo) => ({
  event: "message.received",
  data: { id: `w${++seq}`, from: `${LEAD}@c.us`, body: corpo, type: "text", fromMe: false, isGroup: false, kind: "individual" },
});
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-revisao-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await db.execute("PRAGMA foreign_keys = ON");
  await migrar(db);
  enviados = [];
  chamadasIA = [];
  seq = 0;
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

const ctx = (extra = {}) => ({
  db, adminNumero: ADMIN, limitesIA: { respostasPorHora: 3, maxCaracteres: 50 },
  enviar: async (chat, texto) => { enviados.push({ chat, texto }); return {}; },
  agente: async ({ mensagem }) => { chamadasIA.push(mensagem); return { texto: "Resposta da IA" }; },
  ...extra,
});

test("configuração dos limites: padrões 30/h e 2.000 caracteres, com faixas seguras", () => {
  assert.deepEqual(configLimitesIA({}), { respostasPorHora: 30, maxCaracteres: 2000 });
  assert.deepEqual(configLimitesIA({ IA_RESPOSTAS_POR_HORA: "60", IA_MAX_CARACTERES: "4000" }), { respostasPorHora: 60, maxCaracteres: 4000 });
  assert.deepEqual(configLimitesIA({ IA_RESPOSTAS_POR_HORA: "1", IA_MAX_CARACTERES: "99999999" }), { respostasPorHora: 30, maxCaracteres: 2000 });
  assert.equal(cortarMensagem("abc", 10), "abc");
  assert.match(cortarMensagem("x".repeat(20), 10), /^x{10}… \[mensagem cortada/);
});

test("mensagem enorme chega cortada à IA e ao histórico", async () => {
  await processarEventoOpenWA(ctx(), evento("y".repeat(5000)));
  assert.equal(chamadasIA.length, 1);
  assert.ok(chamadasIA[0].length < 120);
  const { rows } = await db.execute("SELECT content FROM mensagens_historico WHERE role = 'user'");
  assert.ok(rows[0].content.length < 120);
});

test("passou do teto de respostas por hora: IA em silêncio, contato pausado e consultor avisado uma vez", async () => {
  for (let i = 0; i < 3; i += 1) assert.equal((await processarEventoOpenWA(ctx(), evento(`oi ${i}`))).acao, "respondido");
  assert.equal((await processarEventoOpenWA(ctx(), evento("mais uma"))).acao, "limite_ia");
  assert.equal(chamadasIA.length, 3);
  const aviso = enviados.filter((e) => e.chat === `${ADMIN}@c.us`);
  assert.equal(aviso.length, 1);
  assert.match(aviso[0].texto, /Limite da IA atingido/);
  const c = (await db.execute(`SELECT status_relacionamento FROM contatos WHERE phone_number = '${LEAD}'`)).rows[0];
  assert.equal(c.status_relacionamento, "pausado_humano");
  // pausado: as próximas mensagens só ficam no histórico (regra 2), sem novo aviso
  assert.equal((await processarEventoOpenWA(ctx(), evento("e agora?"))).acao, "salvo_pausado");
  assert.equal(enviados.filter((e) => e.chat === `${ADMIN}@c.us`).length, 1);
});

test("apagar dados do cliente: exige o nome da empresa e apaga tudo do card e do telefone, sem tocar nos outros", async () => {
  const sql = [
    `INSERT INTO contatos (phone_number, nome) VALUES ('${LEAD}', 'Ana'), ('5500900000002', 'Outro')`,
    `INSERT INTO mensagens_historico (phone_number, role, content) VALUES ('${LEAD}', 'user', 'oi'), ('5500900000002', 'user', 'oi')`,
    `INSERT INTO oportunidades (id, phone_number, nome_ou_razao_social) VALUES (1, '${LEAD}', '[EXEMPLO] Loja Ána'), (2, '${LEAD}', 'Card antigo'), (3, '5500900000002', 'Outro cliente')`,
    `INSERT INTO interacoes_cliente (oportunidade_id, tipo, mensagem) VALUES (1, 'whatsapp_enviado', 'x'), (3, 'whatsapp_enviado', 'y')`,
    `INSERT INTO compromissos (oportunidade_id, titulo, inicio) VALUES (2, 'Reunião', '2026-12-01 13:00:00')`,
    `INSERT INTO contatos_registrados (oportunidade_id, canal) VALUES (1, 'ligacao')`,
    `INSERT INTO aprovacoes_pendentes (phone_number, dados, status, oportunidade_id) VALUES ('${LEAD}', '{}', 'aprovado', 1)`,
    `INSERT INTO cliente_usuarios (id, name, email, "emailVerified", "createdAt", "updatedAt", status_acesso, oportunidade_id) VALUES
      ('u1', 'Ana', 'ana@x.example', 0, '2026-11-01', '2026-11-01', 'liberado', 1)`,
    `INSERT INTO cliente_sessoes (id, "expiresAt", token, "createdAt", "updatedAt", "userId") VALUES ('s1', '2026-12-01', 't', '2026-11-01', '2026-11-01', 'u1')`,
  ];
  for (const s of sql) await db.execute(s);
  await assert.rejects(apagarDadosCliente(db, 1, { confirmacao: "Loja" }), (e) => e.status === 400 && /nome da empresa/.test(e.message));
  await assert.rejects(apagarDadosCliente(db, 99, { confirmacao: "x" }), (e) => e.status === 404);

  // confirmação aceita maiúsculas/minúsculas e espaços a mais
  const r = await apagarDadosCliente(db, 1, { confirmacao: "  [exemplo]   loja ána " });
  assert.equal(r.itens.cards, 2);
  const conta = async (t) => Number((await db.execute(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n);
  assert.equal(await conta("oportunidades"), 1);
  assert.equal(await conta("contatos"), 1);
  assert.equal(await conta("mensagens_historico"), 1);
  assert.equal(await conta("interacoes_cliente"), 1);
  for (const t of ["compromissos", "contatos_registrados", "aprovacoes_pendentes", "cliente_usuarios", "cliente_sessoes"]) assert.equal(await conta(t), 0, t);
});

test("avisos de conta nova: até 5 por hora, um aviso de excesso e depois silêncio", async () => {
  const agora = new Date("2026-11-29T12:00:00Z");
  const avisos = [];
  for (let i = 1; i <= 8; i += 1) {
    await db.execute({
      sql: `INSERT INTO cliente_usuarios (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 0, ?, ?)`,
      args: [`u${i}`, `Pessoa ${i}`, `p${i}@x.example`, new Date(agora.getTime() - 60_000).toISOString(), agora.toISOString()],
    });
    await avisarContaNova({ name: `Pessoa ${i}` }, { db, agora, adminNumero: ADMIN, enviar: async (_c, t) => avisos.push(t) });
  }
  assert.equal(avisos.length, AVISOS_CONTA_POR_HORA + 1);
  assert.equal(avisos.at(-1), TEXTO_EXCESSO_CONTAS);
  // uma hora depois, volta a avisar
  const depois = new Date(agora.getTime() + 2 * 3_600_000);
  await avisarContaNova({ name: "Nova" }, { db, agora: depois, adminNumero: ADMIN, enviar: async (_c, t) => avisos.push(t) });
  assert.match(avisos.at(-1), /Nova conta na área do cliente/);
});

test("cabeçalhos de segurança: sem moldura em outro site, nosniff, HSTS e permissões desligadas", () => {
  const h = Object.fromEntries(CABECALHOS_SEGURANCA.map((x) => [x.key, x.value]));
  assert.match(h["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.equal(h["X-Frame-Options"], "DENY");
  assert.equal(h["X-Content-Type-Options"], "nosniff");
  assert.match(h["Strict-Transport-Security"], /max-age=63072000/);
  assert.match(h["Permissions-Policy"], /camera=\(\)/);
});
