"use client";

// "Apagar todos os dados deste cliente" (LGPD): o consultor confirma digitando o nome da empresa. Sem volta.
// Regras no servidor: services/apagarCliente.js.

import { useId, useState } from "react";
import { apagarDadosCliente } from "../lib/apiLeads.js";

/** @param {{ lead: object, onApagado: () => void }} props */
export default function ApagarDadosCliente({ lead, onApagado }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const nome = lead.nome_ou_razao_social ?? "";

  async function apagar(ev) {
    ev.preventDefault();
    setOcupado(true);
    setErro("");
    try {
      await apagarDadosCliente(lead.id, texto);
      onApagado();
    } catch (e) {
      setErro(e.message);
      setOcupado(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-titulo`} className="rounded-lg border border-red-200 bg-white p-4">
      <h3 id={`${id}-titulo`} className="text-sm font-semibold text-red-900">Apagar dados do cliente (LGPD)</h3>
      <p className="mt-1 text-xs text-slate-600">
        Use quando o cliente pedir a exclusão dos dados. Apaga este card, os outros cards do mesmo telefone, a conversa com o
        bot, o histórico de contatos, a agenda, os diagnósticos e a conta da área do cliente. <strong>Não dá para desfazer.</strong>
      </p>
      {!aberto ? (
        <button type="button" onClick={() => setAberto(true)} className="mt-3 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-800 hover:bg-red-50">
          Apagar todos os dados…
        </button>
      ) : (
        <form onSubmit={apagar} noValidate className="mt-3 grid gap-2">
          <label htmlFor={`${id}-confirma`} className="text-sm text-slate-800">
            Para confirmar, digite o nome da empresa: <strong className="select-all">{nome}</strong>
          </label>
          <input
            id={`${id}-confirma`} value={texto} onChange={(e) => { setTexto(e.target.value); setErro(""); }} autoComplete="off"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {erro && <p role="alert" className="text-sm font-medium text-red-700">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setAberto(false); setTexto(""); }} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Cancelar</button>
            <button
              type="submit" disabled={ocupado || texto.trim().toLowerCase() !== nome.trim().toLowerCase() || !nome}
              className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-40"
            >
              {ocupado ? "Apagando…" : "Apagar definitivamente"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
