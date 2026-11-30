// Editar os dados do card e busca no Kanban (pedido do consultor, 30/11/2026).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { editarDadosCard } from "../services/editarCard.js";
import { passaNaBusca } from "../lib/buscaCards.js";

let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-editar-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
  await db.execute(`INSERT INTO contatos (phone_number, nome) VALUES ('5500900000001', '[EXEMPLO] Perfil')`);
  await db.execute(`INSERT INTO oportunidades (id, phone_number, whatsapp_contato, nome_ou_razao_social, volume_mensal)
    VALUES (1, '5500900000001', '5500900000001', '[EXEMPLO] Loja', 'R$ 10 mil')`);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("edita empresa, contato, telefone de contato, e-mail e diagnóstico; a conversa do bot continua no mesmo número", async () => {
  const l = await editarDadosCard(db, 1, {
    empresa: "  [EXEMPLO]   Loja Nova ", nome_contato: "[EXEMPLO] Ana", telefone: "(21) 98888-7777", email: "Ana@Loja.COM",
    volume_mensal: "R$ 50 mil", descricao_negocio: "Linha 1\nLinha 2", documento: "12.345.678/0001-90",
  });
  assert.equal(l.nome_ou_razao_social, "[EXEMPLO] Loja Nova");
  assert.equal(l.nome_contato, "[EXEMPLO] Ana");
  assert.equal(l.whatsapp_contato, "5521988887777");
  assert.equal(l.phone_number, "5500900000001");
  assert.equal(l.email_contato, "ana@loja.com");
  assert.equal(l.volume_mensal, "R$ 50 mil");
  assert.equal(l.descricao_negocio, "Linha 1\nLinha 2");
  // vazio apaga
  assert.equal((await editarDadosCard(db, 1, { volume_mensal: "", email: "" })).volume_mensal, null);
});

test("recusa empresa vazia, telefone e e-mail inválidos, campo não editável e card inexistente", async () => {
  await assert.rejects(editarDadosCard(db, 1, { empresa: " " }), (e) => e.status === 400 && Boolean(e.dados.erros.empresa));
  await assert.rejects(editarDadosCard(db, 1, { telefone: "123" }), (e) => Boolean(e.dados.erros.telefone));
  await assert.rejects(editarDadosCard(db, 1, { email: "x@" }), (e) => Boolean(e.dados.erros.email));
  await assert.rejects(editarDadosCard(db, 1, { status_kanban: "Aprovado" }), /não editável/);
  await assert.rejects(editarDadosCard(db, 1, { fornecedor_operacao: "Kluubpay" }), /não editável/);
  await assert.rejects(editarDadosCard(db, 1, {}), /Nada para atualizar/);
  await assert.rejects(editarDadosCard(db, 99, { empresa: "X Ltda" }), (e) => e.status === 404);
  // nada mudou
  const { rows } = await db.execute("SELECT nome_ou_razao_social, whatsapp_contato FROM oportunidades WHERE id = 1");
  assert.deepEqual([rows[0].nome_ou_razao_social, rows[0].whatsapp_contato], ["[EXEMPLO] Loja", "5500900000001"]);
});

test("busca por nome (sem acento), contato, e-mail, documento e telefone em qualquer formato", () => {
  const card = {
    nome_ou_razao_social: "Padaria São João", nome_contato: "Mônica", nome_perfil: "Moni", email_contato: "financeiro@padaria.com",
    documento: "12.345.678/0001-90", whatsapp_contato: "5511977776666", phone_number: "5511977776666",
  };
  for (const termo of ["", "padaria", "SAO JOAO", "monica", "moni", "financeiro@", "padaria.com", "12.345", "12345678",
    "(11) 97777-6666", "97777-6666", "+55 11 97777 6666", "6666"]) {
    assert.ok(passaNaBusca(card, termo), `deveria achar: "${termo}"`);
  }
  for (const termo of ["farmácia", "98888", "ana@", "77"]) assert.ok(!passaNaBusca(card, termo), `não deveria achar: "${termo}"`);
});
