"use client";

// Dashboard Executivo: meta de lucro, TPV, contas em operação, conversão do funil,
// alocação por parceiro e auditoria de risco (MED). Dados de /api/dashboard/metrics.

import { useCallback, useEffect, useState } from "react";
import { buscarMetricas } from "../../../lib/apiLeads.js";
import { KLUUBPAY, PUSHIN_PAY, WOOVI } from "../../../lib/custosParceiros.js";
import ClientDetailView, { BadgeFornecedor } from "../../../components/ClientDetailView.jsx";
import AprovacoesPendentes from "../../../components/AprovacoesPendentes.jsx";

const PERIODOS = [
  ["mes", "Mês atual"],
  ["60d", "60 dias"],
  ["90d", "90 dias"],
  ["120d", "120 dias"],
  ["personalizado", "Personalizado"],
];

const hojeISO = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD no fuso do navegador
const inicioMesISO = () => `${hojeISO().slice(0, 8)}01`;

// Cores por entidade (validadas): sempre acompanhadas do nome escrito ao lado.
const NUM_INT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const COR_PARCEIRO = { [PUSHIN_PAY]: "#1baf7a", [KLUUBPAY]: "#2a78d6", [WOOVI]: "#0B1F44", null: "#a3a29b" };
const COR_FUNIL = "#2a78d6";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const BRL_COMPACTO = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const PCT = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

const compacto = (v) => (Math.abs(v) >= 10000 ? BRL_COMPACTO.format(v) : BRL.format(v));
const porcento = (v) => (v === null || v === undefined ? "—" : PCT.format(v));

const STATUS_MED = {
  dentro: { rotulo: "Dentro do teto", icone: "✓", classe: "border-green-300 bg-green-50 text-green-800" },
  acima: { rotulo: "Acima do teto", icone: "▲", classe: "border-red-300 bg-red-50 text-red-800" },
  sem_referencia: { rotulo: "Sem teto declarado", icone: "–", classe: "border-slate-300 bg-slate-50 text-slate-700" },
  sem_lancamento: { rotulo: "Sem lançamento", icone: "–", classe: "border-slate-300 bg-slate-50 text-slate-700" },
};

function Tile({ rotulo, valor, detalhe, children, destaque = false }) {
  return (
    <section className={`rounded-lg border bg-white p-4 ${destaque ? "border-slate-400 sm:col-span-2" : "border-slate-200"}`}>
      <h2 className="text-sm font-medium text-slate-600">{rotulo}</h2>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{valor}</p>
      {children}
      {detalhe && <p className="mt-1 text-xs text-slate-500">{detalhe}</p>}
    </section>
  );
}

/** Medidor da meta: trilho claro do mesmo tom; verde ao bater a meta. */
function MedidorMeta({ progresso }) {
  const largura = Math.max(0, Math.min(progresso, 1)) * 100;
  const batida = progresso >= 1;
  return (
    <div className="mt-3">
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progresso * 100)}
        aria-label="Progresso da meta de lucro"
        className="h-2.5 w-full overflow-hidden rounded-full"
        style={{ background: batida ? "#cfeccf" : "#cde2fb" }}
      >
        <div className="h-full rounded-full" style={{ width: `${largura}%`, background: batida ? "#0ca30c" : "#2a78d6" }} />
      </div>
      <p className="mt-1 text-sm tabular-nums text-slate-700">
        {porcento(Math.max(progresso, 0))} da meta{batida ? " · meta batida ✓" : ""}
      </p>
    </div>
  );
}

function ResumoFases({ fases, periodo, foraDoFunil }) {
  const maior = Math.max(1, ...fases.map((f) => f.chegaram));
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">Resumo por fase e conversão · {periodo.toLowerCase()}</h2>
      <p className="text-xs text-slate-500">
        Cards que entraram no período. “Chegaram” conta quem alcançou a fase ou passou dela (perdidos contam até a fase em
        que pararam). Conversão da fase = chegaram nela ÷ chegaram na fase anterior.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2 pr-2 font-medium">Fase</th>
              <th className="px-2 py-2 font-medium">Chegaram</th>
              <th className="px-2 py-2 text-right font-medium">No momento</th>
              <th className="px-2 py-2 text-right font-medium">Perdidos aqui</th>
              <th className="py-2 pl-2 text-right font-medium">Conversão da fase</th>
            </tr>
          </thead>
          <tbody>
            {fases.map((f, i) => (
              <tr key={f.fase} className="border-t border-slate-100">
                <td className="py-2 pr-2 text-slate-800">{i + 1}. {f.fase}</td>
                <td className="px-2 py-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 rounded-r" style={{ width: f.chegaram ? `${(f.chegaram / maior) * 8}rem` : 0, minWidth: f.chegaram ? 4 : 0, background: COR_FUNIL }} aria-hidden="true" />
                    <span className="tabular-nums text-slate-900">{f.chegaram}</span>
                  </div>
                </td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-900">{f.ativos}</td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-700">{f.perdidos || "—"}</td>
                <td className="py-2 pl-2 text-right tabular-nums font-medium text-slate-900">{i === 0 ? "entrada" : porcento(f.conversao)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foraDoFunil && (
        <p className="mt-3 text-xs text-slate-600">
          Fora do funil, no momento: <span className="font-medium text-slate-900">{foraDoFunil.pipeline_futuro}</span> em Pipeline futuro ·{" "}
          <span className="font-medium text-slate-900">{foraDoFunil.sem_perfil}</span> sem perfil (contam no funil até a fase em que estavam).
        </p>
      )}
    </section>
  );
}

function Perdas({ perdas, periodo }) {
  const maior = Math.max(1, ...perdas.motivos.map((m) => m.quantidade));
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">Clientes perdidos · {periodo.toLowerCase()}</h2>
      <p className="text-xs text-slate-500">Marcados como perdidos no período. Um cliente pode ter mais de um motivo.</p>
      <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">{perdas.total}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {perdas.motivos.map((m) => (
          <li key={m.id} className="grid grid-cols-[minmax(0,14rem)_1fr_2rem] items-center gap-2 text-sm">
            <span className="text-slate-700">{m.rotulo}</span>
            <span className="h-2.5 rounded-r bg-slate-400" style={{ width: m.quantidade ? `${(m.quantidade / maior) * 100}%` : 0, minWidth: m.quantidade ? 4 : 0 }} aria-hidden="true" />
            <span className="text-right tabular-nums text-slate-900">{m.quantidade}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BarraSegmentada({ partes, chave, rotulo }) {
  const total = partes.reduce((s, p) => s + p[chave], 0);
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-slate-600">{rotulo}</p>
      {total === 0 ? (
        <div className="h-2 rounded-full bg-slate-100" title="Sem dados" />
      ) : (
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={partes.map((p) => `${p.rotulo} ${porcento(p[chave] / total)}`).join(", ")}>
          {partes.filter((p) => p[chave] > 0).map((p) => (
            <span key={p.rotulo} style={{ width: `${(p[chave] / total) * 100}%`, background: COR_PARCEIRO[p.fornecedor] }} title={`${p.rotulo}: ${porcento(p[chave] / total)}`} />
          ))}
        </div>
      )}
    </div>
  );
}

function Parceiros({ carteira }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">Alocação por parceiro</h2>
      <p className="text-xs text-slate-500">Carteira atual. Volume = último volume real das contas em operação.</p>
      <div className="mt-3 flex flex-col gap-3">
        <BarraSegmentada partes={carteira.parceiros} chave="clientes" rotulo="Clientes" />
        <BarraSegmentada partes={carteira.parceiros} chave="volume" rotulo="Volume real (TPV)" />
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="py-1.5 font-medium">Parceiro</th>
            <th className="py-1.5 text-right font-medium">Clientes</th>
            <th className="py-1.5 text-right font-medium">Operando</th>
            <th className="py-1.5 text-right font-medium">Volume real</th>
          </tr>
        </thead>
        <tbody>
          {carteira.parceiros.map((p) => (
            <tr key={p.rotulo} className="border-b border-slate-100">
              <td className="py-2">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: COR_PARCEIRO[p.fornecedor] }} aria-hidden="true" />
                <span className="text-slate-900">{p.rotulo}</span>
              </td>
              <td className="py-2 text-right tabular-nums text-slate-900">
                {p.clientes} <span className="text-xs text-slate-500">({porcento(p.percentual_clientes)})</span>
              </td>
              <td className="py-2 text-right tabular-nums text-slate-900">{p.em_operacao}</td>
              <td className="py-2 text-right tabular-nums text-slate-900">
                {compacto(p.volume)} <span className="text-xs text-slate-500">({porcento(p.percentual_volume)})</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function BadgeMed({ status }) {
  const s = STATUS_MED[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium ${s.classe}`}>
      <span aria-hidden="true">{s.icone}</span> {s.rotulo}
    </span>
  );
}

function Auditoria({ contas, alertas, abrir }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Auditoria operacional e risco</h2>
          <p className="text-xs text-slate-500">Contas em “Operando” e “Operando dentro das expectativas”. Clique para abrir o card.</p>
        </div>
        {alertas > 0 && (
          <p role="alert" className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm font-medium text-red-800">
            ▲ {alertas} {alertas === 1 ? "conta" : "contas"} com MED acima do teto declarado
          </p>
        )}
      </div>
      {contas.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">Nenhuma conta em operação ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-4 py-2 font-medium">Cliente</th>
                <th className="px-2 py-2 font-medium">Parceiro</th>
                <th className="px-2 py-2 text-right font-medium">Volume declarado</th>
                <th className="px-2 py-2 text-right font-medium">Volume real</th>
                <th className="px-2 py-2 text-right font-medium">MED real / teto</th>
                <th className="px-2 py-2 text-right font-medium">Lucro lançado</th>
                <th className="px-2 py-2 text-right font-medium">Transações no mês</th>
                <th className="px-2 py-2 text-right font-medium">Lucro calculado</th>
                <th className="px-4 py-2 font-medium">Status do MED</th>
              </tr>
            </thead>
            <tbody>
              {contas.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => abrir(c.id)}
                  className={`cursor-pointer border-b border-slate-100 hover:bg-slate-50 ${c.med_status === "acima" ? "bg-red-50/40" : ""}`}
                >
                  <td className="px-4 py-2">
                    <button type="button" onClick={(e) => { e.stopPropagation(); abrir(c.id); }} className="text-left font-medium text-slate-900 underline-offset-2 hover:underline">
                      {c.nome ?? "Sem nome"}
                    </button>
                    {c.documento && <span className="block text-xs text-slate-500">{c.documento}</span>}
                  </td>
                  <td className="px-2 py-2"><BadgeFornecedor fornecedor={c.fornecedor} /></td>
                  <td className="px-2 py-2 text-right text-slate-700">{c.volume_declarado_texto ?? "—"}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-900">
                    {BRL.format(c.volume_real)}
                    {c.atingimento_volume !== null && (
                      <span className="block text-xs text-slate-500">{porcento(c.atingimento_volume)} do declarado</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-900">
                    {NUM.format(c.med_real)}%
                    <span className="block text-xs text-slate-500">teto {c.med_teto !== null ? `${NUM.format(c.med_teto)}%` : (c.med_teto_texto ?? "não informado")}</span>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-900">{c.lucro_real ? BRL.format(c.lucro_real) : "—"}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-700">
                    {c.lucro_calculado ? (
                      <>
                        {NUM_INT.format(c.lucro_calculado.transacoes)}
                        <span className="block text-xs text-slate-500">{NUM_INT.format(c.vendas_mes)} vendas · {NUM_INT.format(c.saques_mes)} saques</span>
                      </>
                    ) : "—"}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-900">
                    {!c.lucro_calculado ? (
                      <span className="text-xs text-slate-400" title="Lucro calculado só para clientes Outros">só Outros</span>
                    ) : c.lucro_calculado.lucro === null ? (
                      <span className="text-xs font-medium text-amber-800">defina o preço na precificação</span>
                    ) : (
                      <>
                        <span className={c.lucro_calculado.lucro < 0 ? "text-red-700" : ""}>{BRL.format(c.lucro_calculado.lucro)}</span>
                        <span className="block text-xs text-slate-500">
                          ({BRL.format(c.lucro_calculado.preco ?? 0)} − {BRL.format(c.lucro_calculado.custo_unitario)}) × {NUM_INT.format(c.lucro_calculado.transacoes)}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-2"><BadgeMed status={c.med_status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const [periodo, setPeriodo] = useState("mes");
  const [datas, setDatas] = useState({ de: inicioMesISO(), ate: hojeISO() });
  const [datasAplicadas, setDatasAplicadas] = useState(null);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [aberto, setAberto] = useState(null);

  const carregar = useCallback(async () => {
    try {
      if (periodo === "personalizado" && !datasAplicadas) return;
      setDados(await buscarMetricas(periodo, datasAplicadas?.de, datasAplicadas?.ate));
      setErro(null);
    } catch (e) {
      setErro(e.message);
    }
  }, [periodo, datasAplicadas]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Dashboard executivo</h1>
          <p className="text-sm text-slate-500">Funil e conversão pelo período. TPV, lucro e MED: último valor lançado em cada conta.</p>
        </div>
        <div role="group" aria-label="Período" className="flex flex-wrap gap-1">
          {PERIODOS.map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              aria-pressed={periodo === id}
              onClick={() => setPeriodo(id)}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                periodo === id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>
        {periodo === "personalizado" && (
          <form
            className="flex w-full flex-wrap items-end justify-end gap-2"
            onSubmit={(e) => { e.preventDefault(); setDatasAplicadas({ ...datas }); }}
          >
            <label className="text-sm text-slate-700">
              De
              <input type="date" required value={datas.de} max={datas.ate} onChange={(e) => setDatas((d) => ({ ...d, de: e.target.value }))} className="ml-2 rounded-md border border-slate-300 px-2 py-1" />
            </label>
            <label className="text-sm text-slate-700">
              Até
              <input type="date" required value={datas.ate} min={datas.de} onChange={(e) => setDatas((d) => ({ ...d, ate: e.target.value }))} className="ml-2 rounded-md border border-slate-300 px-2 py-1" />
            </label>
            <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white">Aplicar</button>
          </form>
        )}
      </header>

      <AprovacoesPendentes onDecidido={carregar} />

      {erro && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {erro} <button type="button" onClick={carregar} className="ml-2 underline">Tentar de novo</button>
        </div>
      )}
      {!dados && !erro && <p className="text-slate-500">Carregando métricas…</p>}

      {dados && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Tile
              destaque
              rotulo={`Meta de lucro líquido (${BRL.format(dados.lucro.meta)})`}
              valor={BRL.format(dados.lucro.realizado)}
              detalhe={`Lucro lançado em ${dados.lucro.contas_com_lancamento} de ${dados.operacao.contas_em_operacao} contas em operação.`}
            >
              <MedidorMeta progresso={dados.lucro.progresso} />
            </Tile>
            <Tile
              rotulo="Lucro calculado · clientes Outros"
              valor={BRL.format(dados.lucro.calculado.lucro)}
              detalhe={dados.lucro.calculado.contas === 0
                ? "Nenhum cliente Outros em operação."
                : `${NUM_INT.format(dados.lucro.calculado.transacoes)} transações · receita ${BRL.format(dados.lucro.calculado.receita)} − custo Outros ${BRL.format(dados.lucro.calculado.custo)}${
                  dados.lucro.calculado.contas_sem_preco ? ` · ${dados.lucro.calculado.contas_sem_preco} sem preço definido` : ""}`}
            />
            <Tile
              rotulo="TPV mensal transacionado"
              valor={compacto(dados.operacao.tpv)}
              detalhe={dados.operacao.volume_declarado > 0
                ? `${porcento(dados.operacao.atingimento_volume)} do volume declarado (${compacto(dados.operacao.volume_declarado)})`
                : "Volume declarado sem valor numérico"}
            />
            <Tile rotulo="Contas em operação" valor={dados.operacao.contas_em_operacao} detalhe="Operando e Operando dentro das expectativas" />
            <Tile
              rotulo={`Conversão do funil · ${dados.periodo.rotulo.toLowerCase()}`}
              valor={porcento(dados.funil.conversao)}
              detalhe={`${dados.funil.convertidos} de ${dados.funil.total} leads chegaram a Aprovado ou adiante`}
            />
          </div>

          <ResumoFases fases={dados.fases} periodo={dados.periodo.rotulo} foraDoFunil={dados.fora_do_funil} />

          <div className="grid gap-3 lg:grid-cols-2">
            <Parceiros carteira={dados.carteira} />
            <Perdas perdas={dados.perdas} periodo={dados.periodo.rotulo} />
          </div>

          <Auditoria contas={dados.contas} alertas={dados.alertas_med.length} abrir={setAberto} />
        </>
      )}

      {aberto && (
        <ClientDetailView
          key={aberto}
          leadId={aberto}
          onFechar={() => {
            setAberto(null);
            carregar(); // o consultor pode ter lançado volume, MED ou lucro
          }}
          onAtualizado={() => {}}
          onMudouPerda={carregar}
        />
      )}
    </main>
  );
}
