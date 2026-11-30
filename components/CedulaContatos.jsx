"use client";

// Quadro de notificações do Kanban em formato de cédula (pedido do consultor, 29/11/2026), abaixo do "+ Novo cliente":
// os contatos de hoje e os atrasados. Desde 30/11/2026 fica fechado numa linha só (resumo + seta) e abre como menu
// suspenso por cima da página, sem empurrar o Kanban. Clicar num nome abre o card. Fora: "Sem perfil".

import { useEffect, useId, useRef, useState } from "react";
import { FASE_SEM_PERFIL } from "../lib/kanban.js";
import { compararUrgencia, estadoContato } from "../lib/proximoContato.js";
import { Bolinha } from "./MarcadorContato.jsx";

const MOLDURA = "rounded-[6px] border-2 border-[#0B1F44] bg-emerald-50";
const TEXTURA = { backgroundImage: "repeating-radial-gradient(circle at 0 0, rgba(11,31,68,0.035) 0 2px, transparent 2px 9px)" };

/** @param {{ leads: object[], agora: Date, onAbrir: (id: number) => void }} props */
export default function CedulaContatos({ leads, agora, onAbrir }) {
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const caixa = useRef(null);

  // Fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!aberta) return undefined;
    const fora = (e) => caixa.current && !caixa.current.contains(e.target) && setAberta(false);
    const esc = (e) => e.key === "Escape" && setAberta(false);
    document.addEventListener("mousedown", fora);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("keydown", esc);
    };
  }, [aberta]);

  const ativos = leads.filter((l) => l.status_kanban !== FASE_SEM_PERFIL);
  const comEstado = ativos.map((l) => ({ lead: l, e: estadoContato(l.proximo_contato_em, agora) }));
  const doDia = comEstado
    .filter((x) => x.e.estado === "atrasado" || x.e.estado === "hoje")
    .sort((a, b) => compararUrgencia(a.lead, b.lead, agora));
  const atrasados = doDia.filter((x) => x.e.estado === "atrasado").length;
  const hoje = doDia.length - atrasados;
  const semData = comEstado.filter((x) => x.e.estado === "sem_data").length;

  return (
    <div ref={caixa} className="relative w-full sm:w-auto">
      <button
        type="button"
        onClick={() => setAberta((a) => !a)}
        aria-expanded={aberta}
        aria-controls={`${id}-lista`}
        className={`${MOLDURA} flex w-full items-center gap-2 px-3 py-1.5 text-sm shadow-sm hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto`}
        style={TEXTURA}
      >
        <span aria-hidden="true">💵</span>
        <span className="font-semibold text-[#0B1F44]">Contatos do dia</span>
        <span className="text-slate-700">
          · {hoje} hoje ·{" "}
          <span className={atrasados ? "font-semibold text-red-700" : ""}>{atrasados} {atrasados === 1 ? "atrasado" : "atrasados"}</span>
        </span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className={`ml-auto h-4 w-4 shrink-0 text-[#0B1F44] transition-transform ${aberta ? "rotate-180" : ""}`}>
          <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {aberta && (
        <section
          id={`${id}-lista`}
          aria-label="Contatos do dia"
          className={`${MOLDURA} absolute right-0 top-full z-40 mt-1 w-[min(24rem,calc(100vw-2rem))] p-1 shadow-lg`}
          style={TEXTURA}
        >
          <div className="max-h-[60vh] overflow-y-auto rounded-[4px] border border-dashed border-[#0B1F44]/40 px-2 py-2">
            {doDia.length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-600">Nenhum contato para hoje nem atrasado.</p>
            ) : (
              <ul className="grid gap-1">
                {doDia.map(({ lead, e }) => (
                  <li key={lead.id}>
                    <button
                      type="button"
                      onClick={() => { setAberta(false); onAbrir(lead.id); }}
                      className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-white/80 focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      <Bolinha cor={e.cor} titulo={e.rotulo} />
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                        {lead.nome_ou_razao_social ?? "Sem nome"}
                        {lead.nome_contato && <span className="font-normal text-slate-500"> · {lead.nome_contato}</span>}
                      </span>
                      <span className={`shrink-0 tabular-nums ${e.estado === "atrasado" ? "font-semibold text-red-800" : "text-amber-900"}`}>{e.rotulo}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {semData > 0 && (
              <p className="mt-1.5 border-t border-dashed border-[#0B1F44]/30 pt-1.5 text-center text-xs text-slate-600">
                {semData} {semData === 1 ? "card sem data" : "cards sem data"} (bolinha cinza): defina o próximo contato.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
