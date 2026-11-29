"use client";

// Lista de clientes perdidos (fora das colunas do Kanban). Abrir mostra a ficha, onde dá para reabrir.

import { useCallback, useEffect, useState } from "react";
import { listarPerdidos } from "../lib/apiLeads.js";
import { rotuloMotivo } from "../lib/motivosPerda.js";
import { dataHora } from "../lib/formato.js";

/** @param {{ onAbrir: (id: number) => void, versao?: number }} props  versao muda → recarrega */
export default function ListaPerdidos({ onAbrir, versao = 0 }) {
  const [perdidos, setPerdidos] = useState([]);
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setPerdidos(await listarPerdidos());
    } catch {
      // Falha ao buscar não quebra o Kanban.
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar, versao]);

  useEffect(() => {
    if (!aberto) return undefined;
    const fechar = (e) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto]);

  return (
    <>
      <button
        type="button"
        onClick={() => { carregar(); setAberto(true); }}
        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        ✕ Perdidos <span className="ml-1 rounded bg-slate-100 px-1.5 text-xs tabular-nums text-slate-600">{perdidos.length}</span>
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center">
          <button type="button" aria-label="Fechar" onClick={() => setAberto(false)} className="absolute inset-0 bg-slate-900/40" />
          <div role="dialog" aria-modal="true" aria-labelledby="perdidos-titulo" className="relative w-full max-w-2xl rounded-lg bg-slate-50 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h2 id="perdidos-titulo" className="font-semibold text-slate-900">Clientes perdidos</h2>
              <button type="button" onClick={() => setAberto(false)} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm">Fechar</button>
            </div>
            <div className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto p-4">
              {perdidos.length === 0 ? (
                <p className="text-sm text-slate-600">Nenhum cliente perdido.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {perdidos.map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        onClick={() => { setAberto(false); onAbrir(l.id); }}
                        className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-slate-400"
                      >
                        <p className="font-semibold text-slate-900">{l.nome_ou_razao_social ?? "Sem nome"}</p>
                        <p className="text-xs text-slate-500">
                          Perdido em {dataHora(l.perdido_em)}{l.fase_ao_perder ? ` · estava em “${l.fase_ao_perder}”` : ""}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">{(l.motivos_perda ?? []).map(rotuloMotivo).join(" · ")}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
