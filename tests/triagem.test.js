// Triagem de quem chama o WhatsApp sem vir do site (roteiro do consultor, 28/11/2026).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { processarEventoOpenWA } = await import("../services/processarMensagem.js");
const { criarAgenteDiagnostico } = await import("../services/aiDiagnosticService.js");
const { MENSAGEM_BOAS_VINDAS, MENSAGEM_CONSENTIMENTO, MENSAGEM_TRANSFERENCIA, lerResposta } = await import("../services/triagem.js");
const { mensagemDiagnostico } = await import("../content/diagnostico.js");

const ADMIN = "5511932070000";
const LEAD = "5511974880000";
let pasta, db, enviados, seq, chamadasModelo, classificacoes;

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-triagem-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
  enviados = []; seq = 0; chamadasModelo = 0; classificacoes = [];
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

const ctx = (classificar = async () => ({ decisao: "indefinido", resposta: "" })) => ({
  db, adminNumero: ADMIN,
  enviar: async (chatId, texto) => { enviados.push({ chatId, texto }); return { messageId: "m" }; },
  agente: criarAgenteDiagnostico({
    chamarModelo: async () => { chamadasModelo += 1; return { resposta: "Qual é o seu nome?", concluir: false, resumo_executivo: null, dados: {} }; },
    classificar: async (e) => { classificacoes.push(e); return classificar(e); },
  }),
});
const msg = (texto, de = LEAD) => ({
  event: "message.received",
  data: { id: `t${++seq}`, from: `${de}@c.us`, body: texto, type: "text", fromMe: false, isGroup: false, kind: "individual" },
});
const contato = async () => (await db.execute({ sql: "SELECT * FROM contatos WHERE phone_number = ?", args: [LEAD] })).rows[0];
const paraLead = () => enviados.filter((e) => e.chatId === `${LEAD}@c.us`).map((e) => e.texto);
const paraConsultor = () => enviados.filter((e) => e.chatId === `${ADMIN}@c.us`).map((e) => e.texto);

test("primeira mensagem direta: boas-vindas fixas com as 3 opções, sem chamar a IA", async () => {
  await processarEventoOpenWA(ctx(), msg("Boa tarde"));
  assert.deepEqual(paraLead(), [MENSAGEM_BOAS_VINDAS]);
  assert.match(MENSAGEM_BOAS_VINDAS, /assistente virtual do Alexandre, especialista em meios de pagamento da Pushin Pay/);
  assert.equal((await contato()).triagem, "menu");
  assert.equal(chamadasModelo, 0);
});

for (const [opcao, motivo] of [["1", /assunto pessoal/], ["2", /já é cliente e precisa de suporte/]]) {
  test(`opção ${opcao}: passa para o consultor (bot pausado + aviso), sem card`, async () => {
    await processarEventoOpenWA(ctx(), msg("Oi"));
    const r = await processarEventoOpenWA(ctx(), msg(opcao));
    assert.equal(r.acao, "encaminhado");
    assert.equal(paraLead().at(-1), MENSAGEM_TRANSFERENCIA);
    assert.match(paraConsultor()[0], motivo);
    assert.match(paraConsultor()[0], /\+5511974880000/);
    const c = await contato();
    assert.equal(c.status_relacionamento, "pausado_humano");
    assert.equal(c.triagem, "encaminhado");
    // Pausado: a próxima mensagem não recebe resposta (regra 2).
    await processarEventoOpenWA(ctx(), msg("alô?"));
    assert.equal(paraLead().length, 2);
    assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM oportunidades")).rows[0].n), 0);
  });
}

test("opção 3 → pergunta se pode fazer perguntas → sim → diagnóstico com a IA", async () => {
  await processarEventoOpenWA(ctx(), msg("Olá"));
  await processarEventoOpenWA(ctx(), msg("3"));
  assert.equal(paraLead().at(-1), MENSAGEM_CONSENTIMENTO);
  assert.equal((await contato()).triagem, "consentimento");
  const r = await processarEventoOpenWA(ctx(), msg("Pode sim"));
  assert.equal(r.acao, "respondido");
  assert.equal(paraLead().at(-1), "Qual é o seu nome?");
  assert.equal((await contato()).triagem, "comercial");
  assert.equal(chamadasModelo, 1);
  await processarEventoOpenWA(ctx(), msg("Sou a Ana"));
  assert.equal(chamadasModelo, 2); // depois da triagem, só diagnóstico
});

test("opção 3 e recusa as perguntas → passa para o consultor", async () => {
  await processarEventoOpenWA(ctx(), msg("Olá"));
  await processarEventoOpenWA(ctx(), msg("3"));
  const r = await processarEventoOpenWA(ctx(), msg("Não"));
  assert.equal(r.acao, "encaminhado");
  assert.match(paraConsultor()[0], /preferiu não responder/);
  assert.equal((await contato()).status_relacionamento, "pausado_humano");
});

test("texto livre vai para a classificação da IA; indefinido repete a pergunta sem avançar", async () => {
  await processarEventoOpenWA(ctx(), msg("Oi"));
  await processarEventoOpenWA(ctx(async () => ({ decisao: "comercial", resposta: "" })), msg("quero saber das taxas de Pix pra minha loja"));
  assert.equal(classificacoes[0].etapa, "menu");
  assert.equal(paraLead().at(-1), MENSAGEM_CONSENTIMENTO);
  await processarEventoOpenWA(ctx(async () => ({ decisao: "indefinido", resposta: "Pode responder sim ou não?" })), msg("hmm"));
  assert.equal(paraLead().at(-1), "Pode responder sim ou não?");
  assert.equal((await contato()).triagem, "consentimento");
});

test("quem vem do site pula a triagem e vai direto ao diagnóstico", async () => {
  const texto = mensagemDiagnostico({ nome: "Ana", empresa: "Loja", prioridade: "Reduzir taxas", gargalo: "Chargeback" });
  await processarEventoOpenWA(ctx(), msg(texto));
  assert.deepEqual(paraLead(), ["Qual é o seu nome?"]);
  assert.equal(chamadasModelo, 1);
  assert.equal((await contato()).triagem, null);
});

test("falha da classificação: segue a regra de falha da IA (pausa e alerta)", async () => {
  await processarEventoOpenWA(ctx(), msg("Oi"));
  const r = await processarEventoOpenWA(ctx(async () => { throw new Error("401 invalid x-api-key"); }), msg("tenho uma dúvida"));
  assert.equal(r.acao, "falha_ia");
  assert.equal((await contato()).status_relacionamento, "pausado_humano");
  assert.match(paraConsultor()[0], /Alerta Operacional/);
});

test("lerResposta reconhece números e sim/não comuns", () => {
  assert.equal(lerResposta("menu", "1"), "pessoal");
  assert.equal(lerResposta("menu", " 2 "), "suporte");
  assert.equal(lerResposta("menu", "3."), "comercial");
  assert.equal(lerResposta("menu", "quero taxas"), null);
  assert.equal(lerResposta("consentimento", "Pode!"), "sim");
  assert.equal(lerResposta("consentimento", "Não"), "nao");
  assert.equal(lerResposta("consentimento", "talvez depois"), null);
});
