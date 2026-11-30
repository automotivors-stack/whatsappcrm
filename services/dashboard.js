// Métricas do Dashboard Executivo. Consultas agregadas e parametrizadas em `oportunidades`.
//
// Dois recortes diferentes, ditos na resposta:
//  - Funil e conversão: leads que entraram no CRM no PERÍODO escolhido (created_at).
//  - Carteira, TPV, lucro e MED: retrato ATUAL, com o último valor lançado em cada conta
//    (o banco guarda um valor por conta, não o histórico mês a mês).

import { FASES_OPERACAO, FASE_APROVADO, FASE_PIPELINE_FUTURO, FASE_SEM_PERFIL, NOMES_FUNIL, foraDoFunil } from "../lib/kanban.js";
import { FORNECEDORES } from "../lib/custosParceiros.js";
import { lucroCalculado } from "../lib/lucroOperacao.js";
import { lerPercentual, lerValorBR } from "../lib/numeros.js";
import { ErroLeads, FILTRO_SEM_PARCEIRO } from "./leads.js";
import { MOTIVOS_PERDA } from "./perdas.js";

/** Período → modificador do datetime() do SQLite (valores fixos; nunca vêm da requisição). */
export const PERIODOS = {
  mes: { rotulo: "Mês atual", modificador: "start of month" },
  "60d": { rotulo: "Últimos 60 dias", modificador: "-60 days" },
  "90d": { rotulo: "Últimos 90 dias", modificador: "-90 days" },
  "120d": { rotulo: "Últimos 120 dias", modificador: "-120 days" },
  tudo: { rotulo: "Desde o início", modificador: null },
};

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
// O banco grava em UTC; o consultor pensa no horário de Brasília (UTC-3, sem horário de verão desde 2019).
const BRASILIA = "-3 hours";
const dataValida = (t) => DATA_ISO.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`));
const dataBR = (t) => t.split("-").reverse().join("/");

/**
 * Recorte de datas para uma coluna. Personalizado: de/ate em AAAA-MM-DD, dias inteiros (ate inclusivo).
 * @returns {{ sql: string, args: any[], rotulo: string, id: string }}  sql começa com " AND " ou é vazio
 */
export function recortePeriodo({ periodo = "mes", de, ate } = {}, coluna = "created_at") {
  if (periodo === "personalizado") {
    if (!dataValida(String(de)) || !dataValida(String(ate))) throw new ErroLeads("Informe as datas inicial e final (AAAA-MM-DD).", 400);
    if (de > ate) throw new ErroLeads("A data inicial precisa ser antes da final.", 400);
    return {
      id: "personalizado",
      sql: ` AND datetime(${coluna}, ?) >= ? AND datetime(${coluna}, ?) < datetime(?, '+1 day')`,
      args: [BRASILIA, `${de} 00:00:00`, BRASILIA, `${ate} 00:00:00`],
      rotulo: `${dataBR(de)} a ${dataBR(ate)}`,
    };
  }
  const p = PERIODOS[periodo];
  if (!p) throw new ErroLeads(`Período inválido. Use ${[...Object.keys(PERIODOS), "personalizado"].join(", ")}.`, 400);
  if (!p.modificador) return { id: periodo, sql: "", args: [], rotulo: p.rotulo };
  return {
    id: periodo,
    sql: ` AND datetime(${coluna}, ?) >= datetime('now', ?, ?)`,
    args: [BRASILIA, BRASILIA, p.modificador],
    rotulo: p.rotulo,
  };
}

/**
 * Resumo por fase do funil, com conversão. Cada card conta até a fase em que está (ou em que estava ao ser
 * perdido). "Chegaram" = cards que alcançaram a fase ou passaram dela; conversão da fase = chegaram nela ÷
 * chegaram na anterior. Sem histórico de movimentação, considera que quem está numa fase passou pelas anteriores.
 * Cards em "Pipeline futuro" ou "Sem perfil" (fora do funil) contam até a fase em que estavam ao sair (fase_ao_sair).
 */
export function resumoFases(cards) {
  const indice = (f) => NOMES_FUNIL.indexOf(f);
  const faseNoFunil = (c) => {
    if (c.perdido) return c.fase_ao_perder;
    return foraDoFunil(c.fase) ? c.fase_ao_sair ?? NOMES_FUNIL[0] : c.fase;
  };
  const chegaram = NOMES_FUNIL.map((_, i) => cards.filter((c) => indice(faseNoFunil(c)) >= i).length);
  return NOMES_FUNIL.map((fase, i) => ({
    fase,
    ativos: cards.filter((c) => !c.perdido && c.fase === fase).length,
    perdidos: cards.filter((c) => c.perdido && c.fase_ao_perder === fase).length,
    chegaram: chegaram[i],
    conversao: i === 0 ? null : pct(chegaram[i], chegaram[i - 1]),
  }));
}

/** Meta de lucro líquido mensal: configuração (META_LUCRO_MENSAL), padrão R$ 25.000. */
export function metaLucroMensal() {
  const v = Number(process.env.META_LUCRO_MENSAL);
  return Number.isFinite(v) && v > 0 ? v : 25000;
}

const num = (v) => (v === null || v === undefined ? 0 : Number(v));
const pct = (parte, todo) => (todo > 0 ? parte / todo : null);

/** Situação do MED de uma conta em operação. */
export function statusMed({ volumeReal, medReal, teto }) {
  if (volumeReal === 0 && medReal === 0) return "sem_lancamento";
  if (teto === null) return "sem_referencia";
  return medReal > teto ? "acima" : "dentro";
}

export async function obterMetricas(db, { periodo = "mes", de, ate } = {}) {
  const recorte = recortePeriodo({ periodo, de, ate }, "created_at");
  const recortePerda = recortePeriodo({ periodo, de, ate }, "perdido_em");

  const [fases, parceiros, operando, perdas] = await Promise.all([
    db.execute({
      sql: `SELECT status_kanban AS fase, perdido_em IS NOT NULL AS perdido, fase_ao_perder, fase_ao_sair
            FROM oportunidades WHERE 1 = 1${recorte.sql}`,
      args: recorte.args,
    }),
    db.execute({
      sql: `SELECT fornecedor_operacao AS fornecedor, COUNT(*) AS clientes,
              SUM(CASE WHEN status_kanban IN (?, ?) THEN 1 ELSE 0 END) AS em_operacao,
              SUM(CASE WHEN status_kanban IN (?, ?) THEN volume_real_mes ELSE 0 END) AS volume
            FROM oportunidades WHERE perdido_em IS NULL AND status_kanban <> ? GROUP BY fornecedor_operacao`,
      args: [...FASES_OPERACAO, ...FASES_OPERACAO, FASE_SEM_PERFIL],
    }),
    db.execute({
      sql: `SELECT id, nome_ou_razao_social, documento, fornecedor_operacao, status_kanban, volume_mensal,
                   volume_real_mes, med_real_mes, taxa_med_operacao, lucro_real_mes, vendas_mes, saques_mes, dados_precificacao
            FROM oportunidades WHERE status_kanban IN (?, ?) AND perdido_em IS NULL
            ORDER BY volume_real_mes DESC, id`,
      args: FASES_OPERACAO,
    }),
    db.execute({
      sql: `SELECT motivos_perda FROM oportunidades WHERE perdido_em IS NOT NULL${recortePerda.sql}`,
      args: recortePerda.args,
    }),
  ]);

  // ---- funil e fases (cards que entraram no período) ----
  const cards = fases.rows.map((r) => ({
    fase: r.fase, perdido: Boolean(num(r.perdido)), fase_ao_perder: r.fase_ao_perder, fase_ao_sair: r.fase_ao_sair,
  }));
  const resumo = resumoFases(cards);
  const foraFunil = {
    pipeline_futuro: cards.filter((c) => !c.perdido && c.fase === FASE_PIPELINE_FUTURO).length,
    sem_perfil: cards.filter((c) => !c.perdido && c.fase === FASE_SEM_PERFIL).length,
  };
  const funil = resumo.map((f) => ({ fase: f.fase, quantidade: f.ativos }));
  const totalPeriodo = cards.length;
  // Convertidos = chegaram a "Aprovado" (conta aprovada), com ou sem fornecedor definido.
  const convertidos = resumo[NOMES_FUNIL.indexOf(FASE_APROVADO)].chegaram;

  // ---- perdas (marcadas no período) ----
  const contagemMotivos = Object.fromEntries(MOTIVOS_PERDA.map((m) => [m.id, 0]));
  for (const r of perdas.rows) {
    let lista = [];
    try { lista = JSON.parse(r.motivos_perda ?? "[]"); } catch { lista = []; }
    for (const m of lista) if (m in contagemMotivos) contagemMotivos[m] += 1;
  }

  // ---- contas em operação (retrato atual) ----
  const contas = operando.rows.map((r) => {
    const volumeReal = num(r.volume_real_mes);
    const medReal = num(r.med_real_mes);
    const volumeDeclarado = lerValorBR(r.volume_mensal);
    const teto = lerPercentual(r.taxa_med_operacao);
    return {
      id: Number(r.id),
      nome: r.nome_ou_razao_social,
      documento: r.documento,
      fornecedor: r.fornecedor_operacao,
      fase: r.status_kanban,
      volume_declarado_texto: r.volume_mensal,
      volume_declarado: volumeDeclarado,
      volume_real: volumeReal,
      atingimento_volume: volumeDeclarado ? volumeReal / volumeDeclarado : null,
      med_real: medReal,
      med_teto_texto: r.taxa_med_operacao,
      med_teto: teto,
      med_status: statusMed({ volumeReal, medReal, teto }),
      lucro_real: num(r.lucro_real_mes),
      vendas_mes: num(r.vendas_mes),
      saques_mes: num(r.saques_mes),
      // Só clientes Woovi: (preço por transação − R$ 0,10) × (vendas + saques). Fica ao lado do lucro lançado.
      lucro_calculado: lucroCalculado({
        fornecedor_operacao: r.fornecedor_operacao, vendas_mes: r.vendas_mes, saques_mes: r.saques_mes,
        volume_real_mes: r.volume_real_mes, dados_precificacao: r.dados_precificacao,
      }),
    };
  });
  const woovi = contas.filter((c) => c.lucro_calculado);
  const calculado = {
    contas: woovi.length,
    contas_sem_preco: woovi.filter((c) => c.lucro_calculado.lucro === null).length,
    transacoes: woovi.reduce((s, c) => s + c.lucro_calculado.transacoes, 0),
    receita: woovi.reduce((s, c) => s + (c.lucro_calculado.receita ?? 0), 0),
    custo: woovi.reduce((s, c) => s + c.lucro_calculado.custo, 0),
    lucro: woovi.reduce((s, c) => s + (c.lucro_calculado.lucro ?? 0), 0),
  };
  const tpv = contas.reduce((s, c) => s + c.volume_real, 0);
  const volumeDeclaradoTotal = contas.reduce((s, c) => s + (c.volume_declarado ?? 0), 0);
  const lucro = contas.reduce((s, c) => s + c.lucro_real, 0);
  const meta = metaLucroMensal();

  // ---- carteira por parceiro (retrato atual, todos os cards) ----
  const porChave = Object.fromEntries(parceiros.rows.map((r) => [r.fornecedor ?? FILTRO_SEM_PARCEIRO, r]));
  const totalClientes = parceiros.rows.reduce((s, r) => s + num(r.clientes), 0);
  const carteira = [...FORNECEDORES, FILTRO_SEM_PARCEIRO].map((chave) => {
    const r = porChave[chave];
    const clientes = num(r?.clientes);
    const volume = num(r?.volume);
    return {
      fornecedor: chave === FILTRO_SEM_PARCEIRO ? null : chave,
      rotulo: chave === FILTRO_SEM_PARCEIRO ? "Sem parceiro" : chave,
      clientes,
      percentual_clientes: pct(clientes, totalClientes),
      em_operacao: num(r?.em_operacao),
      volume,
      percentual_volume: pct(volume, tpv),
    };
  });

  return {
    periodo: { id: recorte.id, rotulo: recorte.rotulo },
    funil: { fases: funil, total: totalPeriodo, convertidos, conversao: pct(convertidos, totalPeriodo) },
    fases: resumo,
    fora_do_funil: foraFunil,
    perdas: {
      total: perdas.rows.length,
      motivos: MOTIVOS_PERDA.map((m) => ({ id: m.id, rotulo: m.rotulo, quantidade: contagemMotivos[m.id] })),
    },
    operacao: {
      referencia: "último valor lançado em cada conta",
      contas_em_operacao: contas.length,
      tpv,
      volume_declarado: volumeDeclaradoTotal,
      atingimento_volume: pct(tpv, volumeDeclaradoTotal),
    },
    lucro: {
      realizado: lucro,
      meta,
      progresso: lucro / meta,
      contas_com_lancamento: contas.filter((c) => c.lucro_real !== 0).length,
      // Lucro calculado dos clientes Woovi (ao lado do lançado; não entra na meta).
      calculado,
    },
    carteira: { total_clientes: totalClientes, parceiros: carteira },
    alertas_med: contas.filter((c) => c.med_status === "acima").map((c) => c.id),
    contas,
  };
}
