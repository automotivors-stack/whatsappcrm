"use client";

// Agenda do card (caminho simples): agenda compromisso no horário de Brasília e manda para a agenda do consultor
// pelo Google Agenda (link já preenchido) ou arquivo .ics (Outlook, Apple). Sem sincronização de volta.

import { useCallback, useEffect, useId, useState } from "react";
import { cancelarCompromisso, criarCompromisso, listarCompromissos } from "../lib/apiLeads.js";
import { doBanco } from "../lib/agenda.js";

const DURACOES = [[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 hora"], [90, "1h30"], [120, "2 horas"]];
const QUANDO = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const CAMPO = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

/** Amanhã às 10h no horário de Brasília, no formato do campo datetime-local. */
function sugestao() {
  const agoraBrasilia = new Date(Date.now() - 3 * 3600_000);
  agoraBrasilia.setUTCDate(agoraBrasilia.getUTCDate() + 1);
  return `${agoraBrasilia.toISOString().slice(0, 10)}T10:00`;
}

export default function AgendaCard({ lead }) {
  const id = useId();
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setLista(await listarCompromissos(lead.id));
    } catch (e) {
      setErro(e.message);
    }
  }, [lead.id]);
  useEffect(() => { carregar(); }, [carregar]);

  const novo = () => setForm({ titulo: `Reunião com ${lead.nome_contato ?? lead.nome_ou_razao_social ?? "cliente"}`, inicio: sugestao(), duracao_min: 30, local: "", notas: "" });

  async function salvar(ev) {
    ev.preventDefault();
    setOcupado(true);
    setErro("");
    try {
      const c = await criarCompromisso(lead.id, { ...form, duracao_min: Number(form.duracao_min) });
      setForm(null);
      await carregar();
      // Abre o Google Agenda já preenchido, dentro do clique (fora dele o navegador bloquearia).
      const aba = window.open(c.link_google, "_blank");
      if (aba) aba.opener = null;
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar(c) {
    if (!window.confirm(`Cancelar "${c.titulo}"? Se já estiver na sua agenda, apague lá também.`)) return;
    try {
      await cancelarCompromisso(c.id);
      await carregar();
    } catch (e) {
      setErro(e.message);
    }
  }

  const agora = Date.now();
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-slate-800">Agenda</h3>
        {!form && (
          <button type="button" onClick={novo} className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white">
            + Agendar compromisso
          </button>
        )}
      </div>
      <div className="flex flex-col gap-3 p-4">
        {form && (
          <form onSubmit={salvar} noValidate className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">
              Assunto
              <input value={form.titulo} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))} className={CAMPO} />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Data e hora (Brasília)
              <input type="datetime-local" value={form.inicio} onChange={(e) => setForm((f) => ({ ...f, inicio: e.target.value }))} className={CAMPO} />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Duração
              <select value={form.duracao_min} onChange={(e) => setForm((f) => ({ ...f, duracao_min: e.target.value }))} className={CAMPO}>
                {DURACOES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">
              Local ou link da reunião <span className="font-normal text-slate-500">(opcional)</span>
              <input value={form.local} maxLength={200} onChange={(e) => setForm((f) => ({ ...f, local: e.target.value }))} placeholder="Google Meet, endereço, telefone…" className={CAMPO} />
            </label>
            <label htmlFor={`${id}-notas`} className="text-sm font-medium text-slate-700 sm:col-span-2">
              Anotações <span className="font-normal text-slate-500">(opcional; vão na descrição do evento)</span>
              <textarea id={`${id}-notas`} rows={2} maxLength={2000} value={form.notas} onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))} className={CAMPO} />
            </label>
            <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
              <button type="button" onClick={() => setForm(null)} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Cancelar</button>
              <button type="submit" disabled={ocupado} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                {ocupado ? "Salvando…" : "Salvar e abrir no Google Agenda"}
              </button>
            </div>
          </form>
        )}

        {erro && <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}

        {lista.length === 0 && !form ? (
          <p className="text-sm text-slate-500">Nenhum compromisso agendado.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lista.map((c) => {
              const passou = doBanco(c.inicio).getTime() < agora;
              return (
                <li key={c.id} className={`rounded-md border p-3 ${passou ? "border-slate-200 bg-slate-50 text-slate-500" : "border-blue-200 bg-blue-50/40"}`}>
                  <p className="text-sm font-semibold text-slate-900">{c.titulo}{passou && <span className="ml-2 text-xs font-normal text-slate-500">(já passou)</span>}</p>
                  <p className="text-xs text-slate-600">
                    {QUANDO.format(doBanco(c.inicio))} · {DURACOES.find(([v]) => v === c.duracao_min)?.[1] ?? `${c.duracao_min} min`}
                    {c.local ? ` · ${c.local}` : ""}
                  </p>
                  {c.notas && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{c.notas}</p>}
                  <div className="mt-2 flex flex-wrap gap-2 text-sm">
                    <a href={c.link_google} target="_blank" rel="noopener noreferrer" className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-50">
                      Google Agenda<span className="sr-only"> (abre em nova aba)</span>
                    </a>
                    <a href={`/api/compromissos/${c.id}/ics`} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-50">
                      Outlook / Apple (.ics)
                    </a>
                    <button type="button" onClick={() => cancelar(c)} className="rounded-md px-2.5 py-1 text-red-800 hover:bg-red-50">Cancelar</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
