"use client";

// Bloco "Contatos" da ficha: registrar um contato feito (canal, anotação e próximo contato obrigatório) e o histórico.
// Interno do consultor (services/contatosRegistrados.js): nunca vai para a área do cliente.

import { useEffect, useId, useState } from "react";
import { listarContatosRegistrados, registrarContato } from "../lib/apiLeads.js";
import { dataHora } from "../lib/formato.js";
import { dataHoraCurta } from "../lib/proximoContato.js";
import { doBanco } from "../lib/agenda.js";

const CANAIS = [
  ["ligacao", "📞 Ligação"], ["whatsapp", "💬 WhatsApp"], ["email", "✉️ E-mail"], ["reuniao", "🤝 Reunião"], ["outro", "• Outro"],
];
const ROTULO = Object.fromEntries(CANAIS);
const CAMPO = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";

/** @param {{ leadId: number, bloqueado?: string, onRegistrado: (proximo: string) => void }} props */
export default function HistoricoContatos({ leadId, bloqueado, onRegistrado }) {
  const id = useId();
  const [lista, setLista] = useState(null);
  const [aberto, setAberto] = useState(false);
  const [canal, setCanal] = useState("ligacao");
  const [anotacao, setAnotacao] = useState("");
  const [proximo, setProximo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let ativo = true;
    listarContatosRegistrados(leadId).then((l) => ativo && setLista(l)).catch((e) => ativo && setErro(e.message));
    return () => { ativo = false; };
  }, [leadId]);

  async function salvar(ev) {
    ev.preventDefault();
    if (!proximo) {
      setErro("Informe a data e o horário do próximo contato.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const r = await registrarContato(leadId, { canal, anotacao, proximo_contato_em: proximo });
      setLista((l) => [r.registro, ...(l ?? [])]);
      setAberto(false);
      setAnotacao("");
      setProximo("");
      onRegistrado?.(r.proximo_contato_em);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div>
      {!aberto ? (
        <button
          type="button" disabled={Boolean(bloqueado)} title={bloqueado || undefined} onClick={() => { setErro(""); setAberto(true); }}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          ✔ Registrar contato
        </button>
      ) : (
        <form onSubmit={salvar} noValidate className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Como foi o contato
            <select value={canal} onChange={(e) => setCanal(e.target.value)} className={CAMPO}>
              {CANAIS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Próximo contato <span className="text-red-700">*</span>
            <input type="datetime-local" value={proximo} onChange={(e) => { setProximo(e.target.value); setErro(""); }} className={CAMPO} />
          </label>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            Anotação
            <textarea rows={3} maxLength={2000} value={anotacao} onChange={(e) => setAnotacao(e.target.value)} className={CAMPO} placeholder="O que foi conversado, o que ficou combinado…" />
          </label>
          {erro && <p role="alert" className="text-sm font-medium text-red-700 sm:col-span-2">{erro}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setAberto(false)} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Cancelar</button>
            <button type="submit" disabled={ocupado} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60">
              {ocupado ? "Salvando…" : "Salvar contato"}
            </button>
          </div>
        </form>
      )}
      {bloqueado && <p className="mt-1 text-xs text-slate-500">{bloqueado}</p>}

      <div className="mt-4">
        {lista === null ? (
          <p className="text-sm text-slate-500">{erro || "Carregando histórico…"}</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum contato registrado ainda.</p>
        ) : (
          <ol className="grid gap-2">
            {lista.map((c) => (
              <li key={c.id} className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-slate-900">{ROTULO[c.canal] ?? c.canal}</span>
                  <span className="text-xs text-slate-500">{dataHora(c.created_at)}</span>
                </div>
                {c.anotacao && <p className="mt-1 whitespace-pre-wrap text-slate-700">{c.anotacao}</p>}
                {c.proximo_contato_em && (
                  <p className="mt-1 text-xs text-slate-500">Próximo contato marcado: {dataHoraCurta(doBanco(c.proximo_contato_em))}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
