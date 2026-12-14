// Cliente perdido (motivos, justificativa, reabrir) e Dashboard: períodos e resumo por fase com conversão.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { marcarPerdido, reabrirPerdido } = await import("../services/perdas.js");
const { listarLeads, obterDossie } = await import("../services/leads.js");
const { obterMetricas, recortePeriodo, resumoFases } = await import("../services/dashboard.js");

let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-perdas-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

async function card(nome, fase = "Contato Recebido", fornecedor = null) {
  const r = await db.execute({
    sql: "INSERT INTO oportunidades (nome_ou_razao_social, status_kanban, fornecedor_operacao) VALUES (?, ?, ?) RETURNING id",
    args: [nome, fase, fornecedor],
  });
  return Number(r.rows[0].id);
}

test("marcar perdido: exige motivo; 'Outros' exige justificativa; motivo inválido recusado", async () => {
  const id = await card("[EXEMPLO] A");
  await assert.rejects(marcarPerdido(db, id, { motivos: [] }), /ao menos um motivo/);
  await assert.rejects(marcarPerdido(db, id, { motivos: ["sumiu"] }), /inválido/);
  await assert.rejects(marcarPerdido(db, id, { motivos: ["outros"], justificativa: "   " }), /justificativa/);
  const r = await marcarPerdido(db, id, { motivos: ["outros", "outra_empresa"], justificativa: "Fechou com o banco." });
  assert.deepEqual(r.motivos, ["outra_empresa", "outros"]); // ordem fixa da lista
  await assert.rejects(marcarPerdido(db, id, { motivos: ["conta_reprovada"] }), (e) => e.status === 409);
  await assert.rejects(marcarPerdido(db, 9999, { motivos: ["conta_reprovada"] }), (e) => e.status === 404);
});

test("perdido sai do Kanban, aparece na lista de perdidos e reabre na mesma fase", async () => {
  const id = await card("[EXEMPLO] B", "Avançado");
  await card("[EXEMPLO] C");
  await marcarPerdido(db, id, { motivos: ["cashout_outras_chaves"] });
  assert.deepEqual((await listarLeads(db)).map((l) => l.nome_ou_razao_social), ["[EXEMPLO] C"]);
  const perdidos = await listarLeads(db, { perdidos: true });
  assert.equal(perdidos.length, 1);
  assert.deepEqual(perdidos[0].motivos_perda, ["cashout_outras_chaves"]);
  assert.equal(perdidos[0].fase_ao_perder, "Avançado");

  await reabrirPerdido(db, id);
  const { lead } = await obterDossie(db, id);
  assert.equal(lead.perdido_em, null);
  assert.equal(lead.status_kanban, "Avançado");
  assert.equal((await listarLeads(db)).length, 2);
  await assert.rejects(reabrirPerdido(db, id), (e) => e.status === 404);
});

test("resumo por fase: chegaram, no momento, perdidos e conversão entre fases", () => {
  const cards = [
    { fase: "Contato Recebido" }, { fase: "Contato Recebido" },
    { fase: "Interessado" },
    { fase: "Avançado" },
    { fase: "Aprovado" },
    { fase: "Interessado", perdido: true, fase_ao_perder: "Interessado" },
  ];
  const r = resumoFases(cards);
  // Com a cadência de contato (14/12/2026), quem está em "Interessado" passou por Contato feito, D3 e D4.
  assert.deepEqual(r.map((f) => f.chegaram), [6, 4, 4, 4, 4, 2, 1, 1, 0, 0]);
  assert.deepEqual(r.map((f) => f.ativos), [2, 0, 0, 0, 1, 1, 0, 1, 0, 0]);
  const por = Object.fromEntries(r.map((f) => [f.fase, f]));
  assert.equal(por.Interessado.perdidos, 1);
  assert.equal(por["Contato Recebido"].conversao, null);
  assert.equal(por["Contato feito"].conversao, 4 / 6);
  assert.equal(por.Interessado.conversao, 4 / 4);
  assert.equal(por["Avançado"].conversao, 2 / 4);
  assert.equal(por.Operando.conversao, 0);
  assert.equal(por["Operando dentro das expectativas"].conversao, null); // nenhum chegou à anterior
});

test("períodos: mês atual, 60/90/120 dias e personalizado validado", () => {
  assert.deepEqual(recortePeriodo({ periodo: "60d" }).args, ["-3 hours", "-3 hours", "-60 days"]);
  assert.deepEqual(recortePeriodo({ periodo: "mes" }).args, ["-3 hours", "-3 hours", "start of month"]);
  assert.equal(recortePeriodo({ periodo: "120d" }).rotulo, "Últimos 120 dias");
  const p = recortePeriodo({ periodo: "personalizado", de: "2026-11-01", ate: "2026-11-15" }, "perdido_em");
  assert.match(p.sql, /datetime\(perdido_em, \?\) >= \? AND datetime\(perdido_em, \?\) < datetime\(\?, '\+1 day'\)/);
  assert.equal(p.rotulo, "01/11/2026 a 15/11/2026");
  assert.throws(() => recortePeriodo({ periodo: "personalizado", de: "2026-11-15", ate: "2026-11-01" }), /antes da final/);
  assert.throws(() => recortePeriodo({ periodo: "personalizado", de: "ontem", ate: "2026-11-01" }), /AAAA-MM-DD/);
  assert.throws(() => recortePeriodo({ periodo: "7d" }), /Período inválido/);
});

test("métricas: perdidos ficam fora da carteira e da operação, contam nas fases e nos motivos", async () => {
  await card("[EXEMPLO] Ativo", "Operando", "Pushin Pay");
  const perdido = await card("[EXEMPLO] Perdido", "Interessado");
  await marcarPerdido(db, perdido, { motivos: ["conta_reprovada", "outra_empresa"] });

  const m = await obterMetricas(db, { periodo: "mes" });
  const interessado = m.fases.find((f) => f.fase === "Interessado");
  assert.equal(interessado.perdidos, 1);
  assert.equal(interessado.chegaram, 2);
  assert.equal(m.carteira.total_clientes, 1);
  assert.equal(m.operacao.contas_em_operacao, 1);
  assert.equal(m.perdas.total, 1);
  assert.equal(m.perdas.motivos.find((x) => x.id === "conta_reprovada").quantidade, 1);
  assert.equal(m.perdas.motivos.find((x) => x.id === "outros").quantidade, 0);

  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // hoje em Brasília
  const pers = await obterMetricas(db, { periodo: "personalizado", de: hoje, ate: hoje });
  assert.equal(pers.funil.total, 2);
  const passado = await obterMetricas(db, { periodo: "personalizado", de: "2020-01-01", ate: "2020-01-31" });
  assert.equal(passado.funil.total, 0);
  assert.equal(passado.perdas.total, 0);
});
