"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FASES, FASE_SEM_PERFIL, exigeFornecedor, exigeProximoContato } from "../../../lib/kanban.js";
import { compararUrgencia, estadoContato } from "../../../lib/proximoContato.js";
import { formatarTelefone } from "../../../lib/telefone.js";
import { passaNaBusca } from "../../../lib/buscaCards.js";
import { Bolinha, RotuloContato } from "../../../components/MarcadorContato.jsx";
import DefinirProximoContato from "../../../components/DefinirProximoContato.jsx";
import CedulaContatos from "../../../components/CedulaContatos.jsx";
import { KLUUBPAY, PUSHIN_PAY, WOOVI } from "../../../lib/custosParceiros.js";
import ClientDetailView, { BadgeFornecedor } from "../../../components/ClientDetailView.jsx";
import AprovacoesPendentes from "../../../components/AprovacoesPendentes.jsx";
import ContasClientes from "../../../components/ContasClientes.jsx";
import ContatosPausados from "../../../components/ContatosPausados.jsx";
import NovoClienteManual from "../../../components/NovoClienteManual.jsx";
import ListaPerdidos from "../../../components/ListaPerdidos.jsx";
import { listarLeads, patchLead } from "../../../lib/apiLeads.js";

const FILTROS = [
  { id: "todos", rotulo: "Todos os Leads", icone: "" },
  { id: PUSHIN_PAY, rotulo: PUSHIN_PAY, icone: "🟢" },
  { id: KLUUBPAY, rotulo: KLUUBPAY, icone: "🔵" },
  { id: WOOVI, rotulo: WOOVI, icone: "⚫" },
  { id: "sem_parceiro", rotulo: "Sem Parceiro", icone: "🟡" },
];

function passaNoFiltro(lead, filtro) {
  if (filtro === "todos") return true;
  if (filtro === "sem_parceiro") return !lead.fornecedor_operacao;
  return lead.fornecedor_operacao === filtro;
}

/** Capa do card: empresa, contato, telefone, e-mail, próximo contato (com a bolinha), transações/dia e fornecedor. */
function CapaCard({ lead, agora, semMarcador }) {
  const e = estadoContato(lead.proximo_contato_em, agora);
  const contato = lead.nome_contato ?? lead.nome_perfil;
  const telefone = lead.whatsapp_contato ?? lead.phone_number;
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-sm font-semibold text-slate-900">{lead.nome_ou_razao_social ?? "Sem nome"}</p>
        {!semMarcador && <Bolinha cor={e.cor} titulo={`Próximo contato: ${e.rotulo}`} />}
      </div>
      {contato && <p className="truncate text-xs text-slate-700">{contato}</p>}
      {telefone && <p className="truncate text-xs text-slate-600 tabular-nums">{formatarTelefone(telefone)}</p>}
      {lead.email_contato && <p className="truncate text-xs text-slate-600">{lead.email_contato}</p>}
      {!semMarcador && (
        <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-600">
          <span>Próximo contato:</span>
          <RotuloContato valor={lead.proximo_contato_em} agora={agora} />
        </p>
      )}
      {lead.transacoes_dia != null && (
        <p className="mt-1 text-xs text-slate-600">Transações/dia: <span className="tabular-nums">{Number(lead.transacoes_dia).toLocaleString("pt-BR")}</span></p>
      )}
      <div className="mt-2">
        <BadgeFornecedor fornecedor={lead.fornecedor_operacao} />
      </div>
    </>
  );
}

export default function KanbanPage() {
  const [leads, setLeads] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState(null);
  const [filtro, setFiltro] = useState("todos");
  const [busca, setBusca] = useState("");
  const cabecalhoRef = useRef(null);
  const [aberto, setAberto] = useState(null); // { id, faseDesejada? }
  const [versaoPerdidos, setVersaoPerdidos] = useState(0);
  const [aviso, setAviso] = useState(null);
  const [arrastando, setArrastando] = useState(null);
  const [colunaAlvo, setColunaAlvo] = useState(null);
  const [pedindoData, setPedindoData] = useState(null); // { lead, fase }
  // Relógio do Kanban: as cores mudam sozinhas (amarelo → vermelho quando passa do horário).
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const carregar = useCallback(async () => {
    try {
      setLeads(await listarLeads());
      setErroCarga(null);
    } catch (e) {
      setErroCarga(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    // Lead aprovado pelo WhatsApp com o Kanban aberto: aparece quando o consultor volta à aba.
    const aoVoltar = () => document.visibilityState === "visible" && carregar();
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
    };
  }, [carregar]);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const contadores = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.id, leads.filter((l) => passaNoFiltro(l, f.id)).length])),
    [leads],
  );
  const visiveis = useMemo(() => leads.filter((l) => passaNoFiltro(l, filtro) && passaNaBusca(l, busca)), [leads, filtro, busca]);
  // Cards de cada fase, de cima para baixo: atrasados, sem data, hoje e agendados (o mais próximo primeiro).
  const porFase = useMemo(
    () => Object.fromEntries(FASES.map((f) => [f.id, visiveis.filter((l) => l.status_kanban === f.id).sort((a, b) => compararUrgencia(a, b, agora))])),
    [visiveis, agora],
  );
  // Soltar um card numa coluna ou no título dela (cabeçalho fixo).
  const alvoDeSoltar = (faseId) => ({
    onDragOver: (e) => {
      e.preventDefault();
      setColunaAlvo(faseId);
    },
    onDragLeave: () => setColunaAlvo((c) => (c === faseId ? null : c)),
    onDrop: (e) => {
      e.preventDefault();
      setColunaAlvo(null);
      const id = Number(e.dataTransfer.getData("text/plain"));
      if (id) mover(id, faseId);
    },
  });

  const substituir = useCallback((lead) => {
    setLeads((atuais) => atuais.map((l) => (l.id === lead.id ? lead : l)));
  }, []);

  /** Move com atualização otimista; desfaz se o servidor recusar. */
  const mover = useCallback(
    async (id, fase) => {
      const lead = leads.find((l) => l.id === id);
      if (!lead || lead.status_kanban === fase) return;
      if (exigeFornecedor(fase) && !lead.fornecedor_operacao) {
        setAberto({ id, faseDesejada: fase });
        setAviso({ tipo: "atencao", texto: `Escolha o fornecedor para mover "${lead.nome_ou_razao_social ?? "o lead"}" para ${fase}.` });
        return;
      }
      // Nenhum card muda de fase sem data e horário futuros do próximo contato (exceto para "Sem perfil").
      const situacao = estadoContato(lead.proximo_contato_em).estado;
      if (exigeProximoContato(fase) && (situacao === "sem_data" || situacao === "atrasado")) {
        setPedindoData({ lead, fase });
        return;
      }
      const anterior = lead.status_kanban;
      substituir({ ...lead, status_kanban: fase });
      try {
        substituir(await patchLead({ id, status_kanban: fase }));
      } catch (e) {
        setLeads((atuais) => atuais.map((l) => (l.id === id ? { ...l, status_kanban: anterior } : l)));
        setAviso({ tipo: "erro", texto: e.message });
      }
    },
    [leads, substituir],
  );

  return (
    <main className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-semibold text-slate-900">Pipeline de Leads</h1>
          <div className="flex w-full flex-col items-end gap-3 sm:w-auto">
            <div className="flex items-center gap-3">
              <p className="text-sm text-slate-500">{leads.length} lead(s) no total</p>
              <ListaPerdidos versao={versaoPerdidos} onAbrir={(id) => setAberto({ id })} />
              <NovoClienteManual onCriado={async (id) => { await carregar(); setAberto({ id }); }} />
            </div>
            {!carregando && <CedulaContatos leads={leads} agora={agora} onAbrir={(id) => setAberto({ id })} />}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <label htmlFor="busca-kanban" className="sr-only">Buscar card por nome, telefone ou e-mail</label>
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
          <input
            id="busca-kanban" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off"
            placeholder="Buscar por nome, telefone ou e-mail"
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
        </div>
        <nav aria-label="Filtrar por fornecedor" className="flex flex-wrap gap-2">
          {FILTROS.map((f) => {
            const ativo = filtro === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltro(f.id)}
                aria-pressed={ativo}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                  ativo ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {f.icone && <span aria-hidden="true">{f.icone}</span>}
                {f.rotulo}
                <span className={`rounded px-1.5 text-xs tabular-nums ${ativo ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>
                  {contadores[f.id]}
                </span>
              </button>
            );
          })}
        </nav>
        {busca.trim() && (
          <p role="status" className="text-sm text-slate-600">
            {visiveis.length === 0 ? "Nenhum card encontrado." : `${visiveis.length} card(s) encontrado(s).`}
            <button type="button" onClick={() => setBusca("")} className="ml-2 font-medium text-blue-700 underline">Limpar busca</button>
          </p>
        )}
        </div>
      </header>

      <div className="mx-4 mt-3 sm:mx-6 empty:hidden">
        <AprovacoesPendentes onDecidido={carregar} />
      </div>
      <div className="mx-4 mt-3 sm:mx-6 empty:hidden">
        <ContasClientes />
      </div>
      <div className="mx-4 mt-3 sm:mx-6 empty:hidden">
        <ContatosPausados />
      </div>

      {aviso && (
        <div
          role="status"
          className={`mx-4 mt-3 rounded-md border px-3 py-2 text-sm sm:mx-6 ${
            aviso.tipo === "erro" ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          {aviso.texto}
        </div>
      )}

      {carregando ? (
        <p className="p-6 text-slate-500">Carregando leads…</p>
      ) : erroCarga ? (
        <div className="p-6">
          <p className="text-red-700">{erroCarga}</p>
          <button type="button" onClick={carregar} className="mt-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">
            Tentar de novo
          </button>
        </div>
      ) : (
        <div className="flex-1 pb-4">
          {/* Títulos das fases: ficam presos no topo ao rolar a página e acompanham a rolagem lateral do quadro. */}
          <div ref={cabecalhoRef} className="sticky top-0 z-20 overflow-hidden border-b border-slate-200 bg-slate-50/95 shadow-sm backdrop-blur">
            <div className="flex min-w-[2250px] flex-nowrap gap-3 px-4 py-2 sm:px-6">
              {FASES.map((fase, indice) => (
                <div
                  key={fase.id}
                  {...alvoDeSoltar(fase.id)}
                  className={`w-[240px] shrink-0 rounded-lg border px-3 py-2 ${
                    colunaAlvo === fase.id ? "border-slate-500 bg-slate-200" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-800">
                      <span className="mr-1 text-slate-400 tabular-nums">{indice + 1}.</span>
                      {fase.id}
                    </h2>
                    <span className="rounded bg-slate-100 px-1.5 text-xs tabular-nums text-slate-600">{porFase[fase.id].length}</span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-slate-500">{fase.descricao}</p>
                </div>
              ))}
            </div>
          </div>

          <div
            className="quadro-rolagem overflow-x-auto px-4 pt-3 sm:px-6"
            onScroll={(e) => {
              if (cabecalhoRef.current) cabecalhoRef.current.scrollLeft = e.currentTarget.scrollLeft;
            }}
          >
            <div className="flex min-w-[2250px] flex-nowrap gap-3 pb-2">
              {FASES.map((fase) => {
                const cards = porFase[fase.id];
                const semPerfil = fase.id === FASE_SEM_PERFIL;
                return (
                  <section
                    key={fase.id}
                    aria-label={fase.id}
                    {...alvoDeSoltar(fase.id)}
                    className={`flex min-h-[60vh] w-[240px] shrink-0 flex-col rounded-lg border bg-slate-100/70 ${
                      colunaAlvo === fase.id ? "border-slate-500 bg-slate-200/70" : "border-slate-200"
                    }`}
                  >
                    <ul className="flex flex-1 flex-col gap-2 p-2">
                      {cards.map((lead) => (
                        <li key={lead.id} className="relative">
                          <button
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/plain", String(lead.id));
                              setArrastando(lead.id);
                            }}
                            onDragEnd={() => setArrastando(null)}
                            onClick={() => setAberto({ id: lead.id })}
                            className={`w-full rounded-md border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-slate-900 ${
                              arrastando === lead.id ? "opacity-50" : ""
                            }`}
                          >
                            <CapaCard lead={lead} agora={agora} semMarcador={semPerfil} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setAberto({ id: lead.id, editar: true })}
                            aria-label={`Editar dados de ${lead.nome_ou_razao_social ?? "card"}`}
                            title="Editar dados do card"
                            className="absolute bottom-2 right-2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-600 hover:border-slate-400 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900"
                          >
                            ✏️
                          </button>
                        </li>
                      ))}
                      {cards.length === 0 && (
                        <li className="px-1 py-3 text-center text-xs text-slate-400">{busca.trim() ? "Nenhum card nesta busca" : "Nenhum lead"}</li>
                      )}
                    </ul>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {pedindoData && (
        <DefinirProximoContato
          lead={pedindoData.lead}
          fase={pedindoData.fase}
          onCancelar={() => setPedindoData(null)}
          onConfirmar={async (valor) => {
            try {
              substituir(await patchLead({ id: pedindoData.lead.id, status_kanban: pedindoData.fase, proximo_contato_em: valor }));
              setPedindoData(null);
              return null;
            } catch (e) {
              return e.message;
            }
          }}
        />
      )}

      {aberto && (
        <ClientDetailView
          key={aberto.id}
          leadId={aberto.id}
          faseDesejada={aberto.faseDesejada}
          editar={Boolean(aberto.editar)}
          onFechar={() => setAberto(null)}
          onAtualizado={substituir}
          onMudouPerda={() => { carregar(); setVersaoPerdidos((v) => v + 1); }}
        />
      )}
    </main>
  );
}
