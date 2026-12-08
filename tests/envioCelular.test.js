// O que o consultor digita no celular do bot (evento message.sent) entra no histórico (desde 08/12/2026 também sem card,
// para a análise da conversa; número IGNORADO sem card fica de fora); o eco da IA e do painel não duplica; a IA nunca é acionada.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { processarEventoOpenWA } from "../services/processarMensagem.js";

const ADMIN = "5511988887777";
const CLIENTE = "5500900000001";
const SEM_CARD = "5500900000002";
let pasta, db, ctx, seq, chamadasIA;

const enviado = (para, corpo, extra = {}) => ({
  event: "message.sent", sessionId: "s1",
  data: { id: `wamid.out.${++seq}`, from: "5511971621758@c.us", to: `${para}@c.us`, chatId: `${para}@c.us`, body: corpo,
    type: "text", fromMe: true, isGroup: false, kind: "individual", ...extra },
});
const historico = async (tel) => (await db.execute({ sql: "SELECT role, content FROM mensagens_historico WHERE phone_number = ? ORDER BY id", args: [tel] })).rows.map((r) => [r.role, r.content]);

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-celular-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await db.execute("PRAGMA foreign_keys = ON");
  await migrar(db);
  seq = 0;
  chamadasIA = 0;
  ctx = { db, adminNumero: ADMIN, enviar: async () => ({}), agente: async () => { chamadasIA += 1; return null; }, esperaEcoMs: 0 };
  await db.execute({ sql: "INSERT INTO contatos (phone_number, nome) VALUES (?, '[EXEMPLO] Ana'), (?, '[EXEMPLO] Pessoal')", args: [CLIENTE, SEM_CARD] });
  await db.execute({ sql: "INSERT INTO oportunidades (phone_number, nome_ou_razao_social) VALUES (?, '[EXEMPLO] Loja')", args: [CLIENTE] });
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("mensagem digitada no celular para um cliente com card vira 'consultor' no histórico, uma vez só", async () => {
  const ev = enviado(CLIENTE, "Oi Ana, te mando a proposta hoje.");
  assert.equal((await processarEventoOpenWA(ctx, ev)).acao, "salvo_consultor");
  assert.equal((await processarEventoOpenWA(ctx, ev)).acao, "duplicado");
  assert.deepEqual(await historico(CLIENTE), [["consultor", "Oi Ana, te mando a proposta hoje."]]);
  assert.equal(chamadasIA, 0);
});

test("eco da resposta da IA e do disparo pelo painel não duplica", async () => {
  await db.execute({ sql: "INSERT INTO mensagens_historico (phone_number, role, content) VALUES (?, 'assistant', 'Qual o volume mensal?')", args: [CLIENTE] });
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "Qual o volume mensal?"))).acao, "ignorado_eco");
  // Disparo pelo painel para outro número do card: fica só em interacoes_cliente.
  await db.execute({ sql: "INSERT INTO interacoes_cliente (oportunidade_id, tipo, destinatario, mensagem) VALUES (1, 'whatsapp_enviado', '5500900000009', 'Segue o link')" });
  assert.equal((await processarEventoOpenWA(ctx, enviado("5500900000009", "Segue o link"))).acao, "ignorado_eco");
  await db.execute({ sql: "INSERT INTO interacoes_cliente (oportunidade_id, tipo, destinatario, mensagem) VALUES (1, 'whatsapp_enviado', ?, 'Proposta enviada')", args: [CLIENTE] });
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "Proposta enviada"))).acao, "ignorado_eco");
  assert.deepEqual(await historico(CLIENTE), [["assistant", "Qual o volume mensal?"]]);
});

test("eco que chega antes de a IA gravar: a segunda conferência, depois da espera, acha o envio", async () => {
  ctx.esperar = async () => {
    await db.execute({ sql: "INSERT INTO mensagens_historico (phone_number, role, content) VALUES (?, 'assistant', 'Resposta da IA')", args: [CLIENTE] });
  };
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "Resposta da IA"))).acao, "ignorado_eco");
  assert.deepEqual(await historico(CLIENTE), [["assistant", "Resposta da IA"]]);
});

test("sem card: grava (análise da conversa); IGNORADO sem card não grava", async () => {
  assert.equal((await processarEventoOpenWA(ctx, enviado(SEM_CARD, "Oi, tudo bem?"))).acao, "salvo_consultor");
  assert.deepEqual(await historico(SEM_CARD), [["consultor", "Oi, tudo bem?"]]);
  await db.execute({ sql: "UPDATE contatos SET analise_ignorar = 1 WHERE phone_number = ?", args: [SEM_CARD] });
  assert.equal((await processarEventoOpenWA(ctx, enviado(SEM_CARD, "conversa pessoal"))).acao, "ignorado_numero_ignorado");
  assert.deepEqual(await historico(SEM_CARD), [["consultor", "Oi, tudo bem?"]]);
  // Com card, IGNORAR não vale: o histórico do card continua.
  await db.execute({ sql: "UPDATE contatos SET analise_ignorar = 1 WHERE phone_number = ?", args: [CLIENTE] });
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "Proposta segue"))).acao, "salvo_consultor");
});

test("conversa que o consultor começa com número novo: contato nasce pausado (sem abordagem) e a mensagem fica", async () => {
  const NOVO = "5500900000077";
  assert.equal((await processarEventoOpenWA(ctx, enviado(NOVO, "Olá, aqui é o Alexandre"))).acao, "salvo_consultor");
  const { rows } = await db.execute({ sql: "SELECT status_relacionamento, triagem FROM contatos WHERE phone_number = ?", args: [NOVO] });
  assert.equal(rows[0].status_relacionamento, "pausado_humano");
  assert.equal(rows[0].triagem, "encaminhado");
  assert.deepEqual(await historico(NOVO), [["consultor", "Olá, aqui é o Alexandre"]]);
});

test("para o consultor, em grupo ou sem fromMe: nada é gravado", async () => {
  assert.equal((await processarEventoOpenWA(ctx, enviado(ADMIN, "nota"))).acao, "ignorado_admin");
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "x", { isGroup: true, kind: "group" }))).acao, "ignorado_nao_individual");
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "x", { fromMe: false }))).acao, "ignorado_evento");
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "x", { chatId: "123@lid", to: "123@lid" }))).acao, "ignorado_sem_telefone");
  assert.deepEqual(await historico(CLIENTE), []);
  assert.equal(Number((await db.execute("SELECT COUNT(*) AS n FROM eventos_processados")).rows[0].n), 0);
});

test("foto enviada pelo celular entra como [image]; o modo do contato não muda", async () => {
  await db.execute({ sql: "UPDATE contatos SET status_relacionamento = 'novo_lead' WHERE phone_number = ?", args: [CLIENTE] });
  assert.equal((await processarEventoOpenWA(ctx, enviado(CLIENTE, "", { type: "image" }))).acao, "salvo_consultor");
  assert.deepEqual(await historico(CLIENTE), [["consultor", "[image]"]]);
  const { rows } = await db.execute({ sql: "SELECT status_relacionamento FROM contatos WHERE phone_number = ?", args: [CLIENTE] });
  assert.equal(rows[0].status_relacionamento, "novo_lead");
});
