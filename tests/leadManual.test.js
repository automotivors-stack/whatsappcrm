// Cadastro manual de clientes que chegaram por fora do WhatsApp (Kanban → "+ Novo cliente").
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const { migrar } = await import("../lib/db.js");
const { criarLeadManual, validarLeadManual } = await import("../services/leadManual.js");
const { atualizarLead, obterDossie } = await import("../services/leads.js");

let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-manual-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

// Próximo contato daqui a 30 dias, às 10:00 de Brasília (o campo aceita até 3 anos à frente).
const daqui30 = new Date(Date.now() + 30 * 86_400_000);
const DATA_FUTURA = `${new Date(daqui30.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)}T10:00`;
const BASE = {
  empresa: "[EXEMPLO] Loja Azul", nome_contato: "[EXEMPLO] Bruno", telefone: "(11) 97777-6666",
  proximo_contato_em: DATA_FUTURA,
};

test("validação: obrigatórios são empresa, contato, telefone e próximo contato; resto opcional", () => {
  const r = validarLeadManual({});
  assert.deepEqual(Object.keys(r.erros).sort(), ["empresa", "nome_contato", "proximo_contato_em", "telefone"]);
  assert.match(validarLeadManual({ ...BASE, proximo_contato_em: "2020-01-01T10:00" }).erros.proximo_contato_em, /futuros/);
  assert.ok(validarLeadManual({ ...BASE, transacoes_dia: "-3" }).erros.transacoes_dia);
  assert.equal(validarLeadManual({ ...BASE, transacoes_dia: "1.200" }).dados.transacoes_dia, 1200);
  assert.equal(validarLeadManual(BASE).dados.proximo_contato_em, `${DATA_FUTURA.slice(0, 10)} 13:00:00`); // Brasília → UTC
  assert.match(validarLeadManual({ ...BASE, proximo_contato_em: "2099-12-01T10:00" }).erros.proximo_contato_em, /distante/);
  assert.ok(validarLeadManual(BASE).dados);
  assert.ok(validarLeadManual({ ...BASE, email: "x" }).erros.email);
  assert.ok(validarLeadManual({ ...BASE, metodos_pagamento: ["Dinheiro"] }).erros.metodos_pagamento);
  assert.ok(validarLeadManual({ ...BASE, tipo_pessoa: "ME" }).erros.tipo_pessoa);
});

test("cria card em Contato Recebido com as fases 1 e 2, observações e IA pausada", async () => {
  const { id } = await criarLeadManual(db, {
    ...BASE, email: "Bruno@Loja.com", descricao_negocio: "Roupas online", volume_mensal: "R$ 80 mil", ticket_medio: "R$ 150",
    metodos_pagamento: ["Boleto", "Pix"], tipo_pessoa: "PJ", onde_opera_hoje: "Outro gateway", taxas_atuais: "Pix 1%",
    limite_por_venda: "R$ 5 mil", limite_saque_diario: "R$ 20 mil", tipo_integracao: "Checkout",
    observacoes: "Indicação do João.\nLigar segunda.",
  });
  const { lead } = await obterDossie(db, id);
  assert.equal(lead.status_kanban, "Contato Recebido");
  assert.equal(lead.origem_card, "manual");
  assert.equal(lead.nome_ou_razao_social, "[EXEMPLO] Loja Azul");
  assert.equal(lead.nome_contato, "[EXEMPLO] Bruno");
  assert.equal(lead.phone_number, "5511977776666");
  assert.equal(lead.email_contato, "bruno@loja.com");
  assert.equal(lead.metodos_pagamento, "Pix, Boleto"); // ordem fixa da lista
  assert.equal(lead.tipo_integracao, "Checkout");
  assert.equal(lead.observacoes, "Indicação do João.\nLigar segunda.");
  assert.equal(lead.status_relacionamento, "pausado_humano"); // regra 2: o consultor responde
  const c = (await db.execute("SELECT origem, triagem FROM contatos WHERE phone_number = '5511977776666'")).rows[0];
  assert.deepEqual([c.origem, c.triagem], ["manual", "comercial"]);
});

test("telefone que já tem card ou diagnóstico aguardando: recusa (409)", async () => {
  const { id } = await criarLeadManual(db, BASE);
  await assert.rejects(criarLeadManual(db, { ...BASE, empresa: "Outra" }), (e) => e.status === 409 && e.dados.oportunidadeId === id);
  await db.execute("INSERT INTO contatos (phone_number) VALUES ('5511955554444')");
  await db.execute("INSERT INTO aprovacoes_pendentes (phone_number, dados) VALUES ('5511955554444', '{}')");
  await assert.rejects(criarLeadManual(db, { ...BASE, telefone: "11955554444" }), (e) => e.status === 409);
});

test("contato que já conversou com o bot: card criado e IA pausada", async () => {
  await db.execute("INSERT INTO contatos (phone_number, nome, status_relacionamento) VALUES ('5511977776666', 'Nome do perfil', 'ia_ativa')");
  const { id } = await criarLeadManual(db, BASE);
  const { lead } = await obterDossie(db, id);
  assert.equal(lead.status_relacionamento, "pausado_humano");
});

test("observações editáveis pela ficha", async () => {
  const { id } = await criarLeadManual(db, BASE);
  const r = await atualizarLead(db, { id, observacoes: "  Retornar   em dezembro  " });
  assert.equal(r.observacoes, "Retornar em dezembro");
  const vazio = await atualizarLead(db, { id, observacoes: "" });
  assert.equal(vazio.observacoes, null);
});

test("link da proposta: só http(s), editável e removível", async () => {
  const { id } = await criarLeadManual(db, BASE);
  const r = await atualizarLead(db, { id, link_proposta: " https://drive.google.com/file/d/abc/view " });
  assert.equal(r.link_proposta, "https://drive.google.com/file/d/abc/view");
  await assert.rejects(atualizarLead(db, { id, link_proposta: "javascript:alert(1)" }), /https/);
  await assert.rejects(atualizarLead(db, { id, link_proposta: "proposta.pdf" }), /inválido/);
  assert.equal((await atualizarLead(db, { id, link_proposta: "" })).link_proposta, null);
});
