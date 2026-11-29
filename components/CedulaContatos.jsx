"use client";

// Quadro de notificações do Kanban em formato de cédula (pedido do consultor, 29/11/2026), abaixo do "+ Novo cliente":
// os contatos de hoje e os atrasados. Clicar num nome abre o card. Fora: "Sem perfil" (os perdidos nem vêm na lista).

import { useState } from "react";
import { FASE_SEM_PERFIL } from "../lib/kanban.js";
import { compararUrgencia, estadoContato } from "../lib/proximoContato.js";
import { Bolinha } from "./MarcadorContato.jsx";

const VISIVEIS = 6;

/** @param {{ leads: object[], agora: Date, onAbrir: (id: number) => void }} props */
export default function CedulaContatos({ leads, agora, onAbrir }) {
  const [todos, setTodos] = useState(false);
  const ativos = leads.filter((l) => l.status_kanban !== FASE_SEM_PERFIL);
  const comEstado = ativos.map((l) => ({ lead: l, e: estadoContato(l.proximo_contato_em, agora) }));
  const doDia = comEstado
    .filter((x) => x.e.estado === "atrasado" || x.e.estado === "hoje")
    .sort((a, b) => compararUrgencia(a.lead, b.lead, agora));
  const atrasados = doDia.filter((x) => x.e.estado === "atrasado").length;
  const hoje = doDia.length - atrasados;
  const semData = comEstado.filter((x) => x.e.estado === "sem_data").length;
  const mostrados = todos ? doDia : doDia.slice(0, VISIVEIS);

  return (
    <section
      aria-label="Contatos do dia"
      className="relative w-full max-w-sm overflow-hidden rounded-[6px] border-2 border-[#0B1F44] bg-emerald-50 p-1 shadow-sm"
      style={{ backgroundImage: "repeating-radial-gradient(circle at 0 0, rgba(11,31,68,0.035) 0 2px, transparent 2px 9px)" }}
    >
      <div className="rounded-[4px] border border-dashed border-[#0B1F44]/40 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full border border-[#0B1F44]/50 bg-white text-xs font-bold text-[#0B1F44]">
            {doDia.length}
          </span>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#0B1F44]/70">Contatos do dia</p>
            <p className="text-sm font-bold text-[#0B1F44]">
              {hoje} {hoje === 1 ? "contato" : "contatos"} hoje · <span className={atrasados ? "text-red-700" : ""}>{atrasados} {atrasados === 1 ? "atrasado" : "atrasados"}</span>
            </p>
          </div>
          <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full border border-[#0B1F44]/50 bg-white text-xs font-bold text-[#0B1F44]">
            {doDia.length}
          </span>
        </div>

        {doDia.length === 0 ? (
          <p className="mt-2 text-center text-xs text-slate-600">Nenhum contato para hoje nem atrasado.</p>
        ) : (
          <ul className="mt-2 grid gap-1">
            {mostrados.map(({ lead, e }) => (
              <li key={lead.id}>
                <button
                  type="button" onClick={() => onAbrir(lead.id)}
                  className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-white/80 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <Bolinha cor={e.cor} titulo={e.rotulo} />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{lead.nome_ou_razao_social ?? "Sem nome"}</span>
                  <span className={`shrink-0 tabular-nums ${e.estado === "atrasado" ? "font-semibold text-red-800" : "text-amber-900"}`}>{e.rotulo}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {doDia.length > VISIVEIS && (
          <button type="button" onClick={() => setTodos((t) => !t)} className="mt-1 w-full text-center text-xs font-medium text-blue-700 underline">
            {todos ? "Mostrar menos" : `Ver todos (${doDia.length})`}
          </button>
        )}
        {semData > 0 && (
          <p className="mt-1.5 border-t border-dashed border-[#0B1F44]/30 pt-1.5 text-center text-xs text-slate-600">
            {semData} {semData === 1 ? "card sem data" : "cards sem data"} (bolinha cinza): defina o próximo contato.
          </p>
        )}
      </div>
    </section>
  );
}
