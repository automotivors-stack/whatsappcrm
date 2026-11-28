"use client";

// Contatos com a IA pausada (modo humano), inclusive os que ainda não têm card no Kanban
// (ex.: a IA falhou no começo da conversa). O consultor reativa a IA por aqui.

import { useCallback, useEffect, useState } from "react";
import { listarContatosPausados, reativarContato } from "../lib/apiLeads.js";
import { dataHora } from "../lib/formato.js";

function situacao(c) {
  if (c.aguardando_aprovacao) return "Diagnóstico aguardando sua aprovação";
  if (c.oportunidade_id) return `Card #${c.oportunidade_id} no Kanban`;
  return "Sem card (a IA parou antes de terminar o diagnóstico)";
}

export default function ContatosPausados() {
  const [contatos, setContatos] = useState([]);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState(null);

  const carregar = useCallback(async () => {
    try {
      setContatos((await listarContatosPausados()).contatos);
    } catch {
      // Falha ao buscar não quebra o Kanban; tenta de novo ao voltar à aba.
    }
  }, []);

  useEffect(() => {
    carregar();
    const aoVoltar = () => document.visibilityState === "visible" && carregar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [carregar]);

  useEffect(() => {
    if (!aberto) return undefined;
    const fechar = (e) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto]);

  async function reativar(c) {
    const nome = c.nome ?? `+${c.telefone}`;
    if (!window.confirm(`Reativar a IA para ${nome}? A próxima mensagem desse contato será respondida pela IA.`)) return;
    setOcupado(true);
    setMensagem(null);
    try {
      await reativarContato(c.telefone);
      setMensagem({ tipo: "ok", texto: `✅ IA reativada para ${nome}.` });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e.message });
    } finally {
      setOcupado(false);
      await carregar();
    }
  }

  if (contatos.length === 0 && !aberto) return null;
  const n = contatos.length;

  return (
    <>
      <button
        type="button"
        onClick={() => { setMensagem(null); setAberto(true); }}
        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
      >
        <span className="font-medium">⏸ {n} {n === 1 ? "contato com a IA pausada" : "contatos com a IA pausada"}</span>
        <span className="underline">Ver contatos</span>
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center">
          <button type="button" aria-label="Fechar" onClick={() => setAberto(false)} className="absolute inset-0 bg-slate-900/40" />
          <div role="dialog" aria-modal="true" aria-labelledby="pausados-titulo" className="relative w-full max-w-2xl rounded-lg bg-slate-50 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h2 id="pausados-titulo" className="font-semibold text-slate-900">Contatos com a IA pausada</h2>
              <button type="button" onClick={() => setAberto(false)} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm">Fechar</button>
            </div>
            <div className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto p-4">
              <p className="text-xs text-slate-500">
                Nesses contatos a IA não responde: você conversa direto pelo WhatsApp do bot. Reative quando quiser que a IA volte a atender.
              </p>
              {mensagem && (
                <p role="status" className={`rounded-md border px-3 py-2 text-sm ${mensagem.tipo === "erro" ? "border-red-300 bg-red-50 text-red-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"}`}>
                  {mensagem.texto}
                </p>
              )}
              {n === 0 ? (
                <p className="text-sm text-slate-600">Nenhum contato pausado.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {contatos.map((c) => (
                    <li key={c.telefone} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{c.nome ?? "Contato sem nome"}</p>
                        <p className="text-xs text-slate-500">
                          WhatsApp +{c.telefone}{c.origem === "site" ? " · veio do site" : ""} · pausado em {dataHora(c.pausado_em)}
                        </p>
                        <p className="text-xs text-slate-500">{situacao(c)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => reativar(c)}
                        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                      >
                        Reativar IA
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
