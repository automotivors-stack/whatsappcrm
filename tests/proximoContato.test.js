// Próximo contato e fases novas (29/11/2026): marcador do card, ordem por urgência, data obrigatória para mudar de fase,
// "Pipeline futuro" e "Sem perfil" fora do funil, e "Sem perfil" apagado pela limpeza depois de 60 dias.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { compararUrgencia, estadoContato, lerProximoContato, paraCampoBrasilia } from "../lib/proximoContato.js";
import { atualizarLead, obterDossie } from "../services/leads.js";
import { resumoFases } from "../services/dashboard.js";
import { limparDadosAntigos } from "../services/limpeza.js";

// 29/11/2026 15:00 em Brasília = 18:00 UTC
const AGORA = new Date("2026-11-29T18:00:00Z");

test("marcador: vermelho passou do horário, amarelo hoje antes do horário, verde depois de hoje, cinza sem data", () => {
  assert.deepEqual(estadoContato(null, AGORA), { estado: "sem_data", cor: "cinza", rotulo: "Definir contato" });
  assert.deepEqual(estadoContato("2026-11-29 13:00:00", AGORA), { estado: "atrasado", cor: "vermelho", rotulo: "Atrasado desde 10:00" });
  assert.deepEqual(estadoContato("2026-11-27 13:00:00", AGORA), { estado: "atrasado", cor: "vermelho", rotulo: "Atrasado 2 dias" });
  assert.deepEqual(estadoContato("2026-11-29 20:30:00", AGORA), { estado: "hoje", cor: "amarelo", rotulo: "Hoje 17:30" });
  // 23:30 de Brasília ainda é hoje, embora já seja dia 30 em UTC
  assert.equal(estadoContato("2026-11-30 02:30:00", AGORA).estado, "hoje");
  assert.deepEqual(estadoContato("2026-11-30 12:00:00", AGORA), { estado: "agendado", cor: "verde", rotulo: "30/11 09:00" });
});

test("ordem na fase: atrasados (mais antigo primeiro), sem data, hoje e agendados (mais próximo primeiro)", () => {
  const cards = [
    { id: 1, proximo_contato_em: "2026-12-05 12:00:00" },
    { id: 2, proximo_contato_em: null },
    { id: 3, proximo_contato_em: "2026-11-29 20:00:00" },
    { id: 4, proximo_contato_em: "2026-11-29 12:00:00" },
    { id: 5, proximo_contato_em: "2026-11-20 12:00:00" },
    { id: 6, proximo_contato_em: "2026-12-01 12:00:00" },
  ];
  assert.deepEqual([...cards].sort((a, b) => compararUrgencia(a, b, AGORA)).map((c) => c.id), [5, 4, 2, 3, 6, 1]);
});

test("data digitada em Brasília: futura, válida e até 3 anos", () => {
  assert.deepEqual(lerProximoContato("2026-11-30T09:00", AGORA), { valor: "2026-11-30 12:00:00" });
  assert.match(lerProximoContato("2026-11-29T14:59", AGORA).erro, /futuros/);
  assert.match(lerProximoContato("", AGORA).erro, /Informe/);
  assert.match(lerProximoContato("2026-02-31T10:00", AGORA).erro, /Informe/);
  assert.match(lerProximoContato("2030-01-01T10:00", AGORA).erro, /distante/);
  assert.equal(paraCampoBrasilia("2026-11-30 12:00:00"), "2026-11-30T09:00");
});

let pasta, db;
const emDias = (d) => {
  const x = new Date(Date.now() + d * 86_400_000 - 3 * 3_600_000);
  return `${x.toISOString().slice(0, 10)}T10:00`;
};
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-proximo-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
  await db.execute(`INSERT INTO oportunidades (id, nome_ou_razao_social, status_kanban) VALUES
    (1, '[EXEMPLO] Sem data', 'Contato Recebido'), (2, '[EXEMPLO] Atrasado', 'Interessado')`);
  await db.execute("UPDATE oportunidades SET proximo_contato_em = datetime('now', '-1 hours') WHERE id = 2");
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("nenhum card muda de fase sem data e horário futuros (exceto para Sem perfil)", async () => {
  await assert.rejects(atualizarLead(db, { id: 1, status_kanban: "Interessado" }), (e) => e.status === 400 && /próximo contato/.test(e.message));
  // data vencida também não serve
  await assert.rejects(atualizarLead(db, { id: 2, status_kanban: "Avançado" }), /próximo contato/);
  await assert.rejects(atualizarLead(db, { id: 1, proximo_contato_em: "2020-01-01T10:00" }), /futuros/);

  const l = await atualizarLead(db, { id: 1, status_kanban: "Interessado", proximo_contato_em: emDias(2) });
  assert.equal(l.status_kanban, "Interessado");
  assert.ok(l.fase_alterada_em);
  // só a data (sem mudar de fase) também vale
  assert.equal((await atualizarLead(db, { id: 2, proximo_contato_em: emDias(1) })).status_kanban, "Interessado");
  // Sem perfil não exige data
  const s = await atualizarLead(db, { id: 1, status_kanban: "Sem perfil" });
  assert.equal(s.status_kanban, "Sem perfil");
  assert.equal(s.fase_ao_sair, "Interessado");
});

test("Pipeline futuro e Sem perfil guardam a fase do funil; voltar ao funil limpa", async () => {
  await atualizarLead(db, { id: 2, status_kanban: "Pipeline futuro", proximo_contato_em: emDias(30) });
  let { lead } = await obterDossie(db, 2);
  assert.equal(lead.fase_ao_sair, "Interessado");
  await atualizarLead(db, { id: 2, status_kanban: "Sem perfil" });
  ({ lead } = await obterDossie(db, 2));
  assert.equal(lead.fase_ao_sair, "Interessado"); // continua a do funil
  await atualizarLead(db, { id: 2, status_kanban: "Avançado", proximo_contato_em: emDias(3) });
  ({ lead } = await obterDossie(db, 2));
  assert.equal(lead.fase_ao_sair, null);
});

test("transações por dia: inteiro, editável e apagável", async () => {
  assert.equal((await atualizarLead(db, { id: 1, transacoes_dia: 350 })).transacoes_dia, 350);
  assert.equal((await atualizarLead(db, { id: 1, transacoes_dia: "" })).transacoes_dia, null);
  await assert.rejects(atualizarLead(db, { id: 1, transacoes_dia: 2.5 }), /inteiro/);
});

test("Dashboard: fora do funil conta até a fase em que estava", () => {
  const r = resumoFases([
    { fase: "Avançado" },
    { fase: "Pipeline futuro", fase_ao_sair: "Avançado" },
    { fase: "Sem perfil", fase_ao_sair: "Interessado" },
    { fase: "Sem perfil", fase_ao_sair: null },
  ]);
  assert.equal(r.length, 10);
  assert.deepEqual(r.map((f) => f.chegaram), [4, 3, 3, 3, 3, 2, 0, 0, 0, 0]);
});

test("limpeza: Sem perfil há mais de 60 dias sai; recente e Pipeline futuro ficam", async () => {
  await db.execute(`INSERT INTO oportunidades (id, nome_ou_razao_social, status_kanban, fase_alterada_em) VALUES
    (3, '[EXEMPLO] Sem perfil velho', 'Sem perfil', datetime('now', '-61 days')),
    (4, '[EXEMPLO] Sem perfil novo', 'Sem perfil', datetime('now', '-5 days')),
    (5, '[EXEMPLO] Futuro velho', 'Pipeline futuro', datetime('now', '-200 days'))`);
  await db.execute("INSERT INTO contatos_registrados (oportunidade_id, canal, anotacao) VALUES (3, 'ligacao', 'sem perfil')");
  const r = await limparDadosAntigos(db);
  assert.equal(r.itens.cards_perdidos, 1);
  assert.equal(r.itens.historico_de_perdidos, 1);
  assert.deepEqual((await db.execute("SELECT id FROM oportunidades ORDER BY id")).rows.map((x) => Number(x.id)), [1, 2, 4, 5]);
});
