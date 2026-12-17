// Lucro calculado dos clientes Woovi (pedido do consultor, 30/11/2026): (preço por transação − R$ 0,10) × (vendas + saques).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { CUSTO_TRANSACAO_WOOVI, FORNECEDORES, WOOVI, itemDeCusto } from "../lib/custosParceiros.js";
import { lucroCalculado } from "../lib/lucroOperacao.js";
import { montarPrecificacao } from "../lib/precificacao.js";
import { montarProposta } from "../lib/proposta.js";
import { atualizarLead } from "../services/leads.js";
import { obterMetricas } from "../services/dashboard.js";

test("o terceiro parceiro (Woovi, hoje \"Outros\") tem R$ 0,10 por transação, com R$ 0,10 por transação (venda ou saque)", () => {
  assert.deepEqual(FORNECEDORES, ["Pushin Pay", "Kluubpay", "Outros"]);
  assert.equal(CUSTO_TRANSACAO_WOOVI, 0.1);
  const item = itemDeCusto(WOOVI, "transacao");
  assert.equal(item.fixo, 0.1);
  assert.equal(item.percentual, 0);
});

test("lucro = (preço − custo) × (vendas + saques); sem preço, não calcula; outro parceiro, null", () => {
  const prec = montarPrecificacao(WOOVI, { itens: { transacao: { fixo: 0.5 } } });
  assert.deepEqual(lucroCalculado({ fornecedor_operacao: WOOVI, vendas_mes: 1000, saques_mes: 200, dados_precificacao: prec }), {
    transacoes: 1200, preco: 0.5, percentual: null, custo_unitario: 0.1, receita: 600, custo: 120, lucro: 480,
  });
  // precificação guardada como texto (como vem do banco) também vale
  assert.equal(lucroCalculado({ fornecedor_operacao: WOOVI, vendas_mes: 10, saques_mes: 0, dados_precificacao: JSON.stringify(prec) }).lucro, 4);
  const semPreco = lucroCalculado({ fornecedor_operacao: WOOVI, vendas_mes: 100, saques_mes: 0, dados_precificacao: null });
  assert.equal(semPreco.lucro, null);
  assert.equal(semPreco.custo, 10);
  assert.equal(lucroCalculado({ fornecedor_operacao: "Pushin Pay", vendas_mes: 100 }), null);
  // preço abaixo do custo dá prejuízo
  const barato = montarPrecificacao(WOOVI, { itens: { transacao: { fixo: 0.05 } } });
  assert.equal(lucroCalculado({ fornecedor_operacao: WOOVI, vendas_mes: 100, saques_mes: 100, dados_precificacao: barato }).lucro, -10);
});

test("proposta da Woovi mostra só o preço ao cliente, nunca o custo de R$ 0,10 (regra 5)", () => {
  const lead = { nome_ou_razao_social: "[EXEMPLO] Loja", fornecedor_operacao: WOOVI, dados_precificacao: montarPrecificacao(WOOVI, { itens: { transacao: { fixo: 0.5 } } }) };
  for (const canal of ["whatsapp", "email"]) {
    const { texto } = montarProposta(lead, canal);
    assert.match(texto, /0,50/);
    assert.doesNotMatch(texto, /0,10|custo|spread|margem/i);
  }
});

let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-woovi-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
  const prec = JSON.stringify(montarPrecificacao(WOOVI, { itens: { transacao: { fixo: 0.4 } } }));
  await db.execute({
    sql: `INSERT INTO oportunidades (id, nome_ou_razao_social, status_kanban, fornecedor_operacao, dados_precificacao, vendas_mes, saques_mes, lucro_real_mes, proximo_contato_em)
          VALUES (1, '[EXEMPLO] Woovi A', 'Operando', 'Outros', ?, 3000, 500, 900, datetime('now', '+2 days')),
                 (2, '[EXEMPLO] Woovi sem preço', 'Operando', 'Outros', NULL, 100, 0, 0, NULL),
                 (3, '[EXEMPLO] Pushin', 'Operando', 'Pushin Pay', NULL, 50, 50, 500, NULL)`,
    args: [prec],
  });
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("vendas e saques do mês: lançados pela ficha, só inteiros zero ou mais", async () => {
  const l = await atualizarLead(db, { id: 1, vendas_mes: 4000, saques_mes: 0 });
  assert.equal(Number(l.vendas_mes), 4000);
  await assert.rejects(atualizarLead(db, { id: 1, vendas_mes: -1 }), /inteiro/);
  await assert.rejects(atualizarLead(db, { id: 1, saques_mes: 2.5 }), /inteiro/);
});

test("Dashboard: lucro calculado por conta e no total, ao lado do lançado (que continua sendo a meta)", async () => {
  const m = await obterMetricas(db, { periodo: "tudo" });
  const porNome = Object.fromEntries(m.contas.map((c) => [c.nome, c]));
  assert.equal(porNome["[EXEMPLO] Woovi A"].lucro_calculado.lucro, 1050); // (0,40 − 0,10) × 3.500
  assert.equal(porNome["[EXEMPLO] Woovi sem preço"].lucro_calculado.lucro, null);
  assert.equal(porNome["[EXEMPLO] Pushin"].lucro_calculado, null);
  assert.deepEqual(m.lucro.calculado, { contas: 2, contas_sem_preco: 1, transacoes: 3600, receita: 1400, custo: 360, lucro: 1050 });
  assert.equal(m.lucro.realizado, 1400); // lançado à mão: 900 + 0 + 500, sem mudança
  assert.ok(m.carteira.parceiros.some((p) => p.fornecedor === "Outros" && p.clientes === 2));
});
