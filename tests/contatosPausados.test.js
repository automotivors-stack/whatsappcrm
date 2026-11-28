// Contatos com a IA pausada: lista (inclusive sem card) e reativação pelo consultor.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pasta = mkdtempSync(join(tmpdir(), "crm-pausados-"));
Object.assign(process.env, { TURSO_DATABASE_URL: `file:${join(pasta, "p.db")}` });

const { getDb, migrar } = await import("../lib/db.js");
const { listarContatosPausados, reativarContato } = await import("../services/contatosPausados.js");
const db = getDb();

before(async () => {
  await migrar(db);
  await db.batch([
    "INSERT INTO contatos (phone_number, nome, status_relacionamento, origem) VALUES ('5511974880001', '[EXEMPLO] Ana', 'pausado_humano', 'site')",
    "INSERT INTO contatos (phone_number, nome, status_relacionamento) VALUES ('5511974880002', '[EXEMPLO] Bia', 'ia_ativa')",
  ]);
});
after(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("lista só os pausados, mesmo sem card", async () => {
  const lista = await listarContatosPausados(db);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].telefone, "5511974880001");
  assert.equal(lista[0].oportunidade_id, null);
  assert.equal(lista[0].origem, "site");
});

test("reativar volta a IA; repetir ou telefone inválido dá erro", async () => {
  const r = await reativarContato(db, { telefone: "(11) 97488-0001" });
  assert.equal(r.status_relacionamento, "ia_ativa");
  const { rows } = await db.execute("SELECT status_relacionamento s FROM contatos WHERE phone_number = '5511974880001'");
  assert.equal(rows[0].s, "ia_ativa");
  await assert.rejects(reativarContato(db, { telefone: "5511974880001" }), /já está com a IA ativa/);
  await assert.rejects(reativarContato(db, { telefone: "123" }), /Telefone inválido/);
  assert.equal((await listarContatosPausados(db)).length, 0);
});
