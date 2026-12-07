"use client";

// Contatos com a IA pausada (modo humano), inclusive os que ainda não têm card no Kanban
// (ex.: a IA falhou no começo da conversa). O consultor reativa a IA por aqui. Desde 07/12/2026 também pausa a IA de um
// número digitado (família e amigos no WhatsApp do bot) e reinicia a conversa de um número sem card; por isso a faixa
// aparece sempre, mesmo sem nenhum contato pausado.

import { useCallback, useEffect, useState } from "react";
import { listarContatosPausados, pausarNumero, reativarContato, reiniciarConversa } from "../lib/apiLeads.js";
import { dataHora } from "../lib/formato.js";

function situacao(c) {
  if (c.aguardando_aprovacao) return "Diagnóstico aguardando sua aprovação";
  if (c.oportunidade_id) return `Card #${c.oportunidade_id} no Kanban`;
  return "Sem card no Kanban";
}

export default function ContatosPausados() {
  const [contatos, setContatos] = useState([]);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState(null);
  const [numero, setNumero] = useState("");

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

  async function agirNumero(tipo) {
    const t = numero.trim();
    if (!t) {
      setMensagem({ tipo: "erro", texto: "Digite o número com DDD, ex.: (11) 98888-7777." });
      return;
    }
    const pergunta = tipo === "pausar"
      ? `Pausar a IA para ${t}? O bot não responde mais a esse número (nem as boas-vindas) até você reativar.`
      : `Reiniciar a conversa de ${t}? Apaga o histórico desse número com o bot; na próxima mensagem ele recebe as boas-vindas de novo. Não tem volta.`;
    if (!window.confirm(pergunta)) return;
    setOcupado(true);
    setMensagem(null);
    try {
      if (tipo === "pausar") {
        await pausarNumero(t);
        setMensagem({ tipo: "ok", texto: `✅ IA pausada para ${t}.` });
      } else {
        await reiniciarConversa(t);
        setMensagem({ tipo: "ok", texto: `✅ Conversa de ${t} reiniciada. Na próxima mensagem, boas-vindas de novo.` });
      }
      setNumero("");
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e.message });
    } finally {
      setOcupado(false);
      await carregar();
    }
  }

  const n = contatos.length;

  return (
    <>
      <button
        type="button"
        onClick={() => { setMensagem(null); setAberto(true); }}
        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
      >
        <span className="font-medium">⏸ {n === 0 ? "Nenhum contato com a IA pausada" : `${n} ${n === 1 ? "contato com a IA pausada" : "contatos com a IA pausada"}`}</span>
        <span className="underline">{n === 0 ? "Pausar ou reiniciar um número" : "Ver contatos"}</span>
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
              <form
                onSubmit={(e) => { e.preventDefault(); agirNumero("pausar"); }}
                className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4"
              >
                <label htmlFor="pausar-numero" className="text-sm font-semibold text-slate-900">Pausar ou reiniciar um número</label>
                <p className="text-xs text-slate-500">
                  Pausar: a IA para de responder a esse número (use para família e amigos). Reiniciar: apaga a conversa dele com o
                  bot (só números sem card) e, na próxima mensagem, ele recebe as boas-vindas de novo.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="pausar-numero"
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    placeholder="(11) 98888-7777"
                    value={numero}
                    onChange={(e) => setNumero(e.target.value)}
                    className="w-full min-w-0 rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:w-auto sm:flex-1"
                  />
                  <button type="submit" disabled={ocupado} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
                    Pausar IA
                  </button>
                  <button type="button" disabled={ocupado} onClick={() => agirNumero("reiniciar")} className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-50">
                    Reiniciar conversa
                  </button>
                </div>
              </form>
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
