"use client";

// Marcar cliente como perdido: um ou mais motivos; "Outros" abre a justificativa (obrigatória).
// Regras no servidor: services/perdas.js.

import { useEffect, useId, useState } from "react";
import { marcarPerdido } from "../lib/apiLeads.js";
import { MOTIVOS_PERDA } from "../lib/motivosPerda.js";

/** @param {{ lead: object, onFeito: () => void, onFechar: () => void }} props */
export default function MarcarPerdido({ lead, onFeito, onFechar }) {
  const id = useId();
  const [motivos, setMotivos] = useState([]);
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const outros = motivos.includes("outros");

  useEffect(() => {
    const fechar = (e) => e.key === "Escape" && !ocupado && onFechar();
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [ocupado, onFechar]);

  async function confirmar(ev) {
    ev.preventDefault();
    if (!motivos.length) return setErro("Escolha ao menos um motivo.");
    if (outros && !justificativa.trim()) {
      document.getElementById(`${id}-just`)?.focus();
      return setErro("Com “Outros”, escreva a justificativa.");
    }
    setOcupado(true);
    setErro("");
    try {
      await marcarPerdido(lead.id, motivos, justificativa);
      onFeito();
    } catch (e) {
      setErro(e.message);
      setOcupado(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <button type="button" aria-label="Fechar" onClick={() => !ocupado && onFechar()} className="absolute inset-0 bg-slate-900/40" />
      <form onSubmit={confirmar} noValidate role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`} className="relative w-full max-w-lg rounded-lg bg-white p-5 shadow-xl">
        <h2 id={`${id}-titulo`} className="text-base font-semibold text-slate-900">Marcar como perdido</h2>
        <p className="mt-1 text-sm text-slate-600">
          {lead.nome_ou_razao_social ?? "Cliente"} sai do Kanban e vai para a lista de perdidos. Dá para reabrir depois.
        </p>

        <fieldset className="mt-4">
          <legend className="text-sm font-medium text-slate-800">Motivo da perda (pode marcar mais de um)</legend>
          <div className="mt-2 flex flex-col gap-2">
            {MOTIVOS_PERDA.map((m) => {
              const marcado = motivos.includes(m.id);
              return (
                <label key={m.id} className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm ${marcado ? "border-slate-900 bg-slate-50" : "border-slate-300"}`}>
                  <input
                    type="checkbox" className="h-4 w-4" checked={marcado}
                    onChange={() => { setErro(""); setMotivos((x) => (marcado ? x.filter((y) => y !== m.id) : [...x, m.id])); }}
                  />
                  {m.rotulo}
                </label>
              );
            })}
          </div>
        </fieldset>

        {outros && (
          <div className="mt-3">
            <label htmlFor={`${id}-just`} className="text-sm font-medium text-slate-800">Justificativa <span className="text-red-700">*</span></label>
            <textarea
              id={`${id}-just`} rows={3} maxLength={2000} value={justificativa}
              onChange={(e) => { setErro(""); setJustificativa(e.target.value); }}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              placeholder="Explique o motivo"
            />
          </div>
        )}

        {erro && <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onFechar} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm">Cancelar</button>
          <button type="submit" disabled={ocupado} className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
            {ocupado ? "Salvando…" : "Marcar como perdido"}
          </button>
        </div>
      </form>
    </div>
  );
}
