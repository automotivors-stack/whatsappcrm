"use client";

// Cadastro manual de cliente que chegou por fora do WhatsApp (indicação, telefone, e-mail, evento…).
// Mesmas perguntas da fase 1 (obrigatórias do diagnóstico) e da fase 2 (secundárias), todas opcionais aqui,
// mais observações. Regras no servidor: services/leadManual.js.

import { useEffect, useId, useState } from "react";
import { criarLeadManual } from "../lib/apiLeads.js";

const METODOS = ["Pix", "Pix automático", "Cartão de crédito", "Boleto", "Saque em cripto"];
const VAZIO = {
  empresa: "", nome_contato: "", email: "", telefone: "",
  descricao_negocio: "", volume_mensal: "", ticket_medio: "", metodos_pagamento: [],
  tipo_pessoa: "", onde_opera_hoje: "", taxas_atuais: "", limite_por_venda: "", limite_saque_diario: "", tipo_integracao: "",
  observacoes: "", proximo_contato_em: "", transacoes_dia: "",
};

const CAMPO = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30";

function Grupo({ titulo, descricao, children }) {
  return (
    <fieldset className="rounded-lg border border-slate-200 bg-white p-4">
      <legend className="px-1 text-sm font-semibold text-slate-800">{titulo}</legend>
      {descricao && <p className="mb-3 text-xs text-slate-500">{descricao}</p>}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** @param {{ onCriado: (id: number) => void }} props */
export default function NovoClienteManual({ onCriado }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [v, setV] = useState(VAZIO);
  const [erros, setErros] = useState({});
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!aberto) return undefined;
    const fechar = (e) => e.key === "Escape" && !ocupado && setAberto(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto, ocupado]);

  const muda = (campo) => (e) => {
    setV((x) => ({ ...x, [campo]: e.target.value }));
    if (erros[campo]) setErros((x) => ({ ...x, [campo]: undefined }));
  };

  // Funções comuns (não componentes): componente definido aqui dentro remontaria a cada tecla e perderia o foco.
  function texto({ campo, rotulo, obrigatorio, tipo = "text", dica, auto, ajuda }) {
    return (
      <div key={campo}>
        <label htmlFor={`${id}-${campo}`} className="text-sm font-medium text-slate-700">
          {rotulo}{obrigatorio && <span className="text-red-700"> *</span>}
        </label>
        <input
          id={`${id}-${campo}`} type={tipo} value={v[campo]} onChange={muda(campo)} placeholder={dica} autoComplete={auto ?? "off"}
          aria-invalid={erros[campo] ? true : undefined} aria-describedby={erros[campo] ? `${id}-${campo}-erro` : undefined}
          className={CAMPO}
        />
        {ajuda && !erros[campo] && <p className="mt-1 text-xs text-slate-500">{ajuda}</p>}
        {erros[campo] && <p id={`${id}-${campo}-erro`} className="mt-1 text-xs font-medium text-red-700">{erros[campo]}</p>}
      </div>
    );
  }

  function opcoes({ campo, rotulo, opcoes: lista }) {
    return (
      <div key={campo}>
        <label htmlFor={`${id}-${campo}`} className="text-sm font-medium text-slate-700">{rotulo}</label>
        <select id={`${id}-${campo}`} value={v[campo]} onChange={muda(campo)} className={CAMPO}>
          <option value="">Não informado</option>
          {lista.map(([valor, rot]) => <option key={valor} value={valor}>{rot}</option>)}
        </select>
      </div>
    );
  }

  async function salvar(ev) {
    ev.preventDefault();
    const faltando = {};
    if (v.empresa.trim().length < 2) faltando.empresa = "Informe a empresa.";
    if (v.nome_contato.trim().length < 2) faltando.nome_contato = "Informe o nome do contato.";
    if (v.telefone.replace(/\D/g, "").length < 10) faltando.telefone = "Telefone com DDD, ex.: (11) 99999-9999.";
    if (!v.proximo_contato_em) faltando.proximo_contato_em = "Informe a data e o horário do próximo contato.";
    if (Object.keys(faltando).length) {
      setErros(faltando);
      document.getElementById(`${id}-${Object.keys(faltando)[0]}`)?.focus();
      return;
    }
    setOcupado(true);
    setMensagem("");
    try {
      const r = await criarLeadManual(v);
      setV(VAZIO);
      setErros({});
      setAberto(false);
      onCriado?.(r.id);
    } catch (e) {
      setErros(e.dados?.erros ?? {});
      setMensagem(e.message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setMensagem(""); setAberto(true); }}
        className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
      >
        + Novo cliente
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4">
          <button type="button" aria-label="Fechar" onClick={() => !ocupado && setAberto(false)} className="absolute inset-0 bg-slate-900/40" />
          <form onSubmit={salvar} noValidate role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`} className="relative my-4 w-full max-w-3xl rounded-lg bg-slate-50 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h2 id={`${id}-titulo`} className="font-semibold text-slate-900">Novo cliente (cadastro manual)</h2>
              <button type="button" onClick={() => setAberto(false)} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm">Fechar</button>
            </div>

            <div className="flex flex-col gap-4 p-4">
              <p className="text-xs text-slate-500">
                Para clientes que chegaram por fora do WhatsApp. O card entra em “Contato Recebido” e a IA fica pausada para
                esse telefone: se o cliente mandar mensagem para o bot, quem responde é você.
              </p>

              <Grupo titulo="Contato">
                {texto({ campo: "empresa", rotulo: "Empresa", obrigatorio: true, auto: "organization" })}
                {texto({ campo: "nome_contato", rotulo: "Nome do contato", obrigatorio: true, auto: "name" })}
                {texto({ campo: "telefone", rotulo: "Telefone (WhatsApp)", obrigatorio: true, tipo: "tel", dica: "(11) 99999-9999", auto: "tel" })}
                {texto({ campo: "email", rotulo: "E-mail", tipo: "email", auto: "email" })}
                {texto({ campo: "proximo_contato_em", rotulo: "Próximo contato (data e horário)", obrigatorio: true, tipo: "datetime-local", ajuda: "Horário de Brasília. Define a cor e a posição do card no Kanban." })}
                {texto({ campo: "transacoes_dia", rotulo: "Transações por dia", tipo: "number", dica: "Ex.: 300" })}
              </Grupo>

              <Grupo titulo="Fase 1 · Diagnóstico" descricao="As perguntas obrigatórias que a IA faz no WhatsApp. Preencha o que já souber.">
                {texto({ campo: "descricao_negocio", rotulo: "Descrição do negócio", dica: "Ex.: loja online de roupas" })}
                {texto({ campo: "volume_mensal", rotulo: "Volume mensal de vendas", dica: "Ex.: R$ 80 mil" })}
                {texto({ campo: "ticket_medio", rotulo: "Ticket médio", dica: "Ex.: R$ 150" })}
                <div className="sm:col-span-2">
                  <p className="text-sm font-medium text-slate-700" id={`${id}-metodos`}>Métodos de pagamento de interesse</p>
                  <div role="group" aria-labelledby={`${id}-metodos`} className="mt-2 flex flex-wrap gap-2">
                    {METODOS.map((m) => {
                      const marcado = v.metodos_pagamento.includes(m);
                      return (
                        <label key={m} className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${marcado ? "border-blue-600 bg-blue-50 text-blue-900" : "border-slate-300 bg-white text-slate-700"}`}>
                          <input
                            type="checkbox" checked={marcado} className="h-4 w-4"
                            onChange={() => setV((x) => ({ ...x, metodos_pagamento: marcado ? x.metodos_pagamento.filter((y) => y !== m) : [...x.metodos_pagamento, m] }))}
                          />
                          {m}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </Grupo>

              <Grupo titulo="Fase 2 · Complementares" descricao="As perguntas secundárias. Também opcionais.">
                {opcoes({ campo: "tipo_pessoa", rotulo: "Conta PJ ou PF", opcoes: [["PJ", "PJ"], ["PF", "PF"]] })}
                {opcoes({ campo: "tipo_integracao", rotulo: "Integração", opcoes: [["API", "Via API"], ["Checkout", "Nosso checkout"]] })}
                {texto({ campo: "onde_opera_hoje", rotulo: "Parceiro atual em meios de pagamento" })}
                {texto({ campo: "taxas_atuais", rotulo: "Taxas que paga hoje" })}
                {texto({ campo: "limite_por_venda", rotulo: "Limite necessário por venda" })}
                {texto({ campo: "limite_saque_diario", rotulo: "Limite necessário de saque diário" })}
              </Grupo>

              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <label htmlFor={`${id}-observacoes`} className="text-sm font-semibold text-slate-800">Observações</label>
                <textarea id={`${id}-observacoes`} rows={4} value={v.observacoes} onChange={muda("observacoes")} maxLength={2000} className={CAMPO} placeholder="Como chegou, quem indicou, próximos passos…" />
              </div>

              {mensagem && <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{mensagem}</p>}

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAberto(false)} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm">Cancelar</button>
                <button type="submit" disabled={ocupado} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {ocupado ? "Salvando…" : "Criar card"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
