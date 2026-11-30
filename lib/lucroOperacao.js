// Lucro calculado dos clientes Woovi (pedido do consultor, 30/11/2026), mostrado no Dashboard AO LADO do lucro lançado à
// mão (lucro_real_mes), para comparar no piloto. Compartilhado entre o servidor e a ficha.
//   receita = preço por transação cobrado do cliente (precificação, item "transacao") × (vendas + saques do mês)
//             + % cobrado × volume real do mês (se houver percentual)
//   custo   = custo Woovi por transação (R$ 0,10, guardado na precificação) × (vendas + saques)
//   lucro   = receita − custo
// Sem preço definido na precificação, o lucro fica null ("defina o preço"): nada é estimado.

import { CUSTO_TRANSACAO_WOOVI, ITEM_TRANSACAO_WOOVI, WOOVI } from "./custosParceiros.js";

const n = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const arred = (v) => Math.round(v * 100) / 100;

function precificacaoDe(lead) {
  const p = lead.dados_precificacao;
  if (!p) return null;
  if (typeof p === "string") {
    try {
      return JSON.parse(p);
    } catch {
      return null;
    }
  }
  return p;
}

/**
 * @returns {null | { transacoes: number, preco: number|null, percentual: number|null, custo_unitario: number,
 *   receita: number|null, custo: number, lucro: number|null }}  null quando o card não é Woovi.
 */
export function lucroCalculado(lead) {
  if (lead.fornecedor_operacao !== WOOVI) return null;
  const transacoes = Math.max(0, n(lead.vendas_mes)) + Math.max(0, n(lead.saques_mes));
  const item = precificacaoDe(lead)?.itens?.[ITEM_TRANSACAO_WOOVI] ?? null;
  const custoUnitario = item?.custo_base?.fixo ?? CUSTO_TRANSACAO_WOOVI;
  const preco = item?.fixo ?? null;
  const percentual = item?.percentual ?? null;
  const custo = arred(custoUnitario * transacoes);
  if (preco === null && percentual === null) {
    return { transacoes, preco: null, percentual: null, custo_unitario: custoUnitario, receita: null, custo, lucro: null };
  }
  const receita = arred((preco ?? 0) * transacoes + (n(lead.volume_real_mes) * (percentual ?? 0)) / 100);
  return { transacoes, preco, percentual, custo_unitario: custoUnitario, receita, custo, lucro: arred(receita - custo) };
}
