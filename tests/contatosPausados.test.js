// Contatos com a IA pausada: lista (inclusive sem card) e reativação pelo consultor.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pasta = mkdtempSync(join(tmpdir(), "crm-pausados-"));
Object.assign(process.env, { TURSO_DATABASE_URL: `file:${join(pasta, "p.db")}` });

const { getDb, migrar } = await import("../lib/db.js");
const { listarContatosPausados, pausarNumero, reativarContato, reiniciarConversa } = await import("../services/contatosPausados.js");
const { variantesTelefone } = await import("../lib/telefone.js");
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

const status = async (fone) =>
  (await db.execute({ sql: "SELECT status_relacionamento s FROM contatos WHERE phone_number = ?", args: [fone] })).rows[0]?.s;

test("variantes do celular brasileiro: com e sem o nono dígito", () => {
  assert.deepEqual(variantesTelefone("5511974885744"), ["5511974885744", "551174885744"]);
  assert.deepEqual(variantesTelefone("551174885744"), ["551174885744", "5511974885744"]);
  assert.deepEqual(variantesTelefone("551133334444"), ["551133334444"]); // fixo: sem nono dígito
  assert.deepEqual(variantesTelefone("14155550100"), ["14155550100"]);
});

test("pausar número que nunca escreveu grava as duas formas e aparece uma vez na lista (07/12/2026)", async () => {
  await pausarNumero(db, { telefone: "(21) 97777-0001" });
  assert.equal(await status("5521977770001"), "pausado_humano");
  assert.equal(await status("552177770001"), "pausado_humano");
  const lista = await listarContatosPausados(db);
  assert.equal(lista.filter((c) => c.telefone.startsWith("5521")).length, 1);
  // Reativar volta as duas formas.
  await reativarContato(db, { telefone: "21977770001" });
  assert.equal(await status("5521977770001"), "ia_ativa");
  assert.equal(await status("552177770001"), "ia_ativa");
  await assert.rejects(pausarNumero(db, { telefone: "12" }), /Telefone inválido/);
});

test("pausar contato que já existe só muda ele (não cria a outra forma)", async () => {
  await pausarNumero(db, { telefone: "11 97488-0002" });
  assert.equal(await status("5511974880002"), "pausado_humano");
  assert.equal(await status("551174880002"), undefined);
  await reativarContato(db, { telefone: "5511974880002" });
});

test("reiniciar apaga a conversa de quem não tem card; com card ou pendência, recusa", async () => {
  await db.batch([
    "INSERT INTO contatos (phone_number, nome, status_relacionamento, triagem, dados_diagnostico) VALUES ('551174883333', '[EXEMPLO] Dani', 'ia_ativa', 'comercial', '{\"descricao_negocio\":\"x\"}')",
    "INSERT INTO mensagens_historico (phone_number, role, content) VALUES ('551174883333', 'user', '[EXEMPLO] Oi')",
    "INSERT INTO aprovacoes_pendentes (phone_number, status, dados) VALUES ('551174883333', 'descartado', '{}')",
  ]);
  const r = await reiniciarConversa(db, { telefone: "(11) 97488-3333" }); // digitado com o 9, gravado sem
  assert.deepEqual(r.itens, { mensagens: 1, diagnosticos: 1, contato: 1 });
  assert.equal(await status("551174883333"), undefined);
  await assert.rejects(reiniciarConversa(db, { telefone: "(11) 97488-3333" }), /não tem conversa/);

  await db.batch([
    "INSERT INTO contatos (phone_number, status_relacionamento) VALUES ('5511974884444', 'ia_ativa')",
    "INSERT INTO oportunidades (phone_number, nome_ou_razao_social, status_kanban) VALUES ('5511974884444', '[EXEMPLO] Loja', 'Contato Recebido')",
  ]);
  await assert.rejects(reiniciarConversa(db, { telefone: "5511974884444" }), /card no Kanban/);
  assert.equal(await status("5511974884444"), "ia_ativa");
});
