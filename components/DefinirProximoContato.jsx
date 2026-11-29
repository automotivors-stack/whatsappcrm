"use client";

// Janela que aparece ao arrastar um card para outra fase sem data futura de próximo contato:
// nenhum card muda de fase sem data e horário definidos (decisão do consultor, 29/11/2026).

import { useEffect, useId, useState } from "react";
import { paraCampoBrasilia } from "../lib/proximoContato.js";

/**
 * @param {{ lead: object, fase: string, onConfirmar: (valor: string) => Promise<string|null>, onCancelar: () => void }} props
 *   onConfirmar devolve a mensagem de erro do servidor, ou null quando deu certo.
 */
export default function DefinirProximoContato({ lead, fase, onConfirmar, onCancelar }) {
  const id = useId();
  const [valor, setValor] = useState(paraCampoBrasilia(lead.proximo_contato_em));
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const fechar = (e) => e.key === "Escape" && !ocupado && onCancelar();
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [ocupado, onCancelar]);

  async function confirmar(ev) {
    ev.preventDefault();
    if (!valor) {
      setErro("Informe a data e o horário do próximo contato.");
      return;
    }
    setOcupado(true);
    const falha = await onConfirmar(valor);
    setOcupado(false);
    if (falha) setErro(falha);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Cancelar" onClick={() => !ocupado && onCancelar()} className="absolute inset-0 bg-slate-900/40" />
      <form onSubmit={confirmar} noValidate role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`} className="relative w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <h2 id={`${id}-titulo`} className="font-semibold text-slate-900">Próximo contato</h2>
        <p className="mt-1 text-sm text-slate-600">
          Para mover <strong>{lead.nome_ou_razao_social ?? "o card"}</strong> para <strong>{fase}</strong>, defina a data e o
          horário do próximo contato.
        </p>
        <label htmlFor={`${id}-data`} className="mt-4 block text-sm font-medium text-slate-700">Data e horário (Brasília)</label>
        <input
          id={`${id}-data`} type="datetime-local" value={valor} autoFocus
          onChange={(e) => { setValor(e.target.value); setErro(""); }}
          aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : undefined}
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        />
        {erro && <p id={`${id}-erro`} role="alert" className="mt-2 text-sm font-medium text-red-700">{erro}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancelar} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm">Cancelar</button>
          <button type="submit" disabled={ocupado} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            {ocupado ? "Movendo…" : `Mover para ${fase}`}
          </button>
        </div>
      </form>
    </div>
  );
}
