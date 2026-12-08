// Análise da conversa do consultor (08/12/2026): pergunta depois de 1 h parada, comandos RESUMO / CARD / NÃO / IGNORAR
// no WhatsApp do consultor; a IA só lê com ordem dele; CARD é a decisão humana (regra 1).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { processarEventoOpenWA } = await import("../services/processarMensagem.js");
const {
  interpretarComando, ehComandoDeConversa, perguntarConversasParadas, textoPergunta, configAnalise, codigoDoTelefone, SCHEMA_ANALISE,
} = await import("../services/analiseConversa.js");

const ADMIN = "5511932070000";
const DANI = "5500900004321";
const ANA = "5500900008765";
let pasta, db, enviados, seq, analises;

const DADOS_VAZIOS = Object.fromEntries(Object.keys(SCHEMA_ANALISE.properties.dados.properties).map((c) => [c, ""]));
const saidaIA = {
  resumo: "[EXEMPLO] Loja de roupas que vende R$ 80 mil por mês no Pix.",
  proximo_passo: "Enviar proposta até sexta.",
  dados: { ...DADOS_VAZIOS, nome_ou_razao_social: "[EXEMPLO] Loja da Dani", volume_mensal: "R$ 80 mil", metodos_pagamento: "Pix" },
};

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-analise-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
  enviados = []; seq = 0; analises = [];
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

const ctx = (analisar = async (e) => { analises.push(e); return saidaIA; }) => ({
  db, adminNumero: ADMIN, soAbordagem: true, analisar,
  enviar: async (chatId, texto) => { enviados.push({ chatId, texto }); return { messageId: "m" }; },
  agente: async () => { throw new Error("a IA não conversa"); },
});
const doConsultor = (texto) => ({
  event: "message.received",
  data: { id: `c${++seq}`, from: `${ADMIN}@c.us`, body: texto, type: "text", fromMe: false, isGroup: false, kind: "individual" },
});
const paraConsultor = () => enviados.filter((e) => e.chatId === `${ADMIN}@c.us`).map((e) => e.texto);

/** Conversa com mensagens do cliente e do consultor, a última há `horas` horas. */
async function conversa(tel, nome, horas = 2) {
  await db.execute({ sql: "INSERT INTO contatos (phone_number, nome, status_relacionamento) VALUES (?, ?, 'pausado_humano')", args: [tel, nome] });
  await db.execute({
    sql: `INSERT INTO mensagens_historico (phone_number, role, content, created_at) VALUES
          (?, 'user', 'Oi, quero saber de Pix', datetime('now', ?)),
          (?, 'consultor', 'Claro! Quanto vende por mês?', datetime('now', ?))`,
    args: [tel, `-${horas + 0.1} hours`, tel, `-${horas} hours`],
  });
}
const linha = async (tel) => (await db.execute({ sql: "SELECT * FROM conversas_analise WHERE phone_number = ? ORDER BY id DESC", args: [tel] })).rows[0];

test("comandos: palavras, dígitos e o 'sim card' do consultor", () => {
  assert.deepEqual(interpretarComando("card 4321"), { palavra: "CARD", numero: "4321" });
  assert.deepEqual(interpretarComando("*Resumo*"), { palavra: "RESUMO", numero: undefined });
  assert.deepEqual(interpretarComando("sim card"), { palavra: "SIM CARD", numero: undefined });
  assert.deepEqual(interpretarComando("Não 4321"), { palavra: "NAO", numero: "4321" });
  assert.deepEqual(interpretarComando("ignorar (11) 98765-4321"), { palavra: "IGNORAR", numero: "11987654321" });
  assert.equal(interpretarComando("card para a Dani"), null);
  // SIM/NÃO: com 1 a 3 dígitos ou com diagnóstico aguardando, é da aprovação; com 4+ dígitos, da conversa.
  assert.equal(ehComandoDeConversa({ palavra: "SIM", numero: "12" }, false), false);
  assert.equal(ehComandoDeConversa({ palavra: "SIM" }, true), false);
  assert.equal(ehComandoDeConversa({ palavra: "SIM" }, false), true);
  assert.equal(ehComandoDeConversa({ palavra: "NAO", numero: "4321" }, true), true);
  assert.equal(ehComandoDeConversa({ palavra: "SIM", numero: "1234" }, true, true), false);
  assert.equal(ehComandoDeConversa({ palavra: "CARD" }, true), true);
});

test("configuração: 60 min parada e 48 h de janela por padrão", () => {
  assert.deepEqual(configAnalise({}), { paradaMin: 60, janelaH: 48, maxPorRodada: 5 });
  assert.equal(configAnalise({ CONVERSA_PARADA_MIN: "120" }).paradaMin, 120);
  assert.equal(configAnalise({ CONVERSA_PARADA_MIN: "1" }).paradaMin, 60);
});

test("cron: pergunta só sobre conversa parada há 1 h, com mensagem do consultor, sem card e sem IGNORAR; uma vez", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await conversa(ANA, "[EXEMPLO] Ana", 0.5); // ainda não parou 1 h
  await conversa("5500900001111", "[EXEMPLO] Antiga", 72); // fora da janela de 48 h
  await conversa("5500900002222", "[EXEMPLO] Família", 2);
  await db.execute("UPDATE contatos SET analise_ignorar = 1 WHERE phone_number = '5500900002222'");
  // Só o cliente falou (o consultor não respondeu): não pergunta.
  await db.execute("INSERT INTO contatos (phone_number) VALUES ('5500900003333')");
  await db.execute("INSERT INTO mensagens_historico (phone_number, role, content, created_at) VALUES ('5500900003333', 'user', 'oi', datetime('now', '-2 hours'))");

  const r = await perguntarConversasParadas(ctx(), configAnalise({}));
  assert.deepEqual(r, { paradas: 1, perguntadas: 1 });
  assert.equal(paraConsultor().length, 1);
  assert.match(paraConsultor()[0], /Dani.*parada há 1 h/);
  assert.match(paraConsultor()[0], /RESUMO 4321[\s\S]*CARD 4321[\s\S]*NÃO 4321[\s\S]*IGNORAR 4321/);
  assert.equal((await linha(DANI)).status, "perguntado");
  // Segunda rodada: nada de novo.
  assert.deepEqual(await perguntarConversasParadas(ctx(), configAnalise({})), { paradas: 0, perguntadas: 0 });
  assert.equal(analises.length, 0); // perguntar não lê a conversa
});

test("conversa recomeçou e parou de novo depois de decidida: pergunta outra vez", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 3);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  await processarEventoOpenWA(ctx(), doConsultor("NÃO"));
  await db.execute({ sql: "INSERT INTO mensagens_historico (phone_number, role, content, created_at) VALUES (?, 'consultor', 'E aí?', datetime('now', '-90 minutes'))", args: [DANI] });
  assert.equal((await perguntarConversasParadas(ctx(), configAnalise({}))).perguntadas, 1);
});

test("aviso que não chegou ao consultor: a pergunta sai e a próxima rodada tenta de novo", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  const falha = { ...ctx(), enviar: async () => { throw new Error("OpenWA fora"); } };
  assert.deepEqual(await perguntarConversasParadas(falha, configAnalise({})), { paradas: 1, perguntadas: 0 });
  assert.equal(await linha(DANI), undefined);
  assert.equal((await perguntarConversasParadas(ctx(), configAnalise({}))).perguntadas, 1);
});

test("NÃO: nada acontece e a IA não lê a conversa", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  const r = await processarEventoOpenWA(ctx(), doConsultor("não"));
  assert.equal(r.acao, "conversa_descartada");
  assert.equal((await linha(DANI)).status, "descartado");
  assert.equal(analises.length, 0);
  assert.match(paraConsultor().at(-1), /não fiz nada/);
});

test("RESUMO (ou 'sim'): a IA lê a conversa, o resumo fica guardado, sem card", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  const r = await processarEventoOpenWA(ctx(), doConsultor("Sim"));
  assert.equal(r.acao, "conversa_resumida");
  assert.equal(analises.length, 1);
  assert.match(analises[0].conversa, /Cliente: Oi, quero saber de Pix\nConsultor: Claro! Quanto vende por mês\?/);
  const l = await linha(DANI);
  assert.equal(l.status, "resumo");
  assert.match(l.resumo, /R\$ 80 mil.*Próximo passo: Enviar proposta até sexta\./);
  assert.equal(JSON.parse(l.dados).volume_mensal, "R$ 80 mil");
  assert.match(paraConsultor().at(-1), /Resumo guardado[\s\S]*CARD 4321/);
  assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM oportunidades")).rows[0].n), 0);
});

test("CARD (ou 'sim card'): resumo + card em 'Contato Recebido' com o dossiê da conversa", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  const r = await processarEventoOpenWA(ctx(), doConsultor("sim card"));
  assert.equal(r.acao, "conversa_card");
  const { rows } = await db.execute("SELECT * FROM oportunidades");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone_number, DANI);
  assert.equal(rows[0].status_kanban, "Contato Recebido");
  assert.equal(rows[0].nome_ou_razao_social, "[EXEMPLO] Loja da Dani");
  assert.equal(rows[0].volume_mensal, "R$ 80 mil");
  assert.match(rows[0].resumo_executivo, /Próximo passo/);
  const l = await linha(DANI);
  assert.equal(l.status, "card");
  assert.equal(Number(l.oportunidade_id), Number(rows[0].id));
  assert.match(paraConsultor().at(-1), /Card criado/);
  // De novo: já tem card, nada duplica.
  const r2 = await processarEventoOpenWA(ctx(), doConsultor("card 4321"));
  assert.equal(r2.acao, "conversa_ja_tem_card");
  assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM oportunidades")).rows[0].n), 1);
});

test("CARD 4321 a qualquer hora, sem pergunta aberta; dígitos ambíguos pedem mais dígitos", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 0.1);
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("card 4321"))).acao, "conversa_card");
  await conversa("5500900014321", "[EXEMPLO] Outra", 0.1);
  await conversa("5500900024321", "[EXEMPLO] Mais uma", 0.1);
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("resumo 4321"))).acao, "conversa_ambigua");
  assert.match(paraConsultor().at(-1), /Mais de um número termina em 4321/);
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("resumo 9999"))).acao, "conversa_inexistente");
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("card 12"))).acao, "conversa_codigo_curto");
});

test("duas perguntas abertas: a palavra sozinha pede o código; o código usa os dígitos que distinguem", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await conversa(ANA, "[EXEMPLO] Ana", 2);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("card"))).acao, "conversa_ambigua");
  assert.match(paraConsultor().at(-1), /2 conversas aguardando[\s\S]*Dani.*4321[\s\S]*Ana.*8765/);
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("RESUMO 8765"))).acao, "conversa_resumida");
  assert.equal((await linha(DANI)).status, "perguntado");
  await db.execute("INSERT INTO contatos (phone_number) VALUES ('5500900014321')");
  assert.equal(await codigoDoTelefone(db, DANI), "04321");
});

test("IGNORAR: não pergunta mais sobre o número", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  assert.equal((await processarEventoOpenWA(ctx(), doConsultor("ignorar 4321"))).acao, "conversa_ignorada");
  const { rows } = await db.execute({ sql: "SELECT analise_ignorar FROM contatos WHERE phone_number = ?", args: [DANI] });
  assert.equal(Number(rows[0].analise_ignorar), 1);
  await db.execute({ sql: "INSERT INTO mensagens_historico (phone_number, role, content, created_at) VALUES (?, 'consultor', 'Beijo, mãe', datetime('now', '-2 hours'))", args: [DANI] });
  assert.equal((await perguntarConversasParadas(ctx(), configAnalise({}))).perguntadas, 0);
});

test("falha da IA: avisa o motivo e a pergunta continua aberta para tentar de novo", async () => {
  await conversa(DANI, "[EXEMPLO] Dani", 2);
  await perguntarConversasParadas(ctx(), configAnalise({}));
  const r = await processarEventoOpenWA(ctx(async () => { throw Object.assign(new Error("tempo"), { name: "APIConnectionTimeoutError" }); }), doConsultor("card"));
  assert.equal(r.acao, "conversa_falha_ia");
  assert.match(paraConsultor().at(-1), /Não consegui analisar[\s\S]*CARD 4321/);
  assert.equal((await linha(DANI)).status, "perguntado");
  assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM oportunidades")).rows[0].n), 0);
});

test("SIM/NÃO com diagnóstico aguardando continua sendo a aprovação de sempre", async () => {
  await db.execute({ sql: "INSERT INTO contatos (phone_number) VALUES (?)", args: [ANA] });
  await db.execute({ sql: "INSERT INTO aprovacoes_pendentes (phone_number, dados) VALUES (?, ?)", args: [ANA, JSON.stringify({ nome_ou_razao_social: "[EXEMPLO] Ana" })] });
  const r = await processarEventoOpenWA(ctx(), doConsultor("SIM"));
  assert.equal(r.acao, "aprovado");
  assert.equal(analises.length, 0);
});

test("texto da pergunta", () => {
  const t = textoPergunta({ nome: "Dani", telefone: DANI, codigo: "4321", paradaMin: 90 });
  assert.match(t, /parada há 90 min/);
  assert.doesNotMatch(textoPergunta({ telefone: DANI, codigo: "4321", paradaMin: 60 }), /undefined|null/);
});
