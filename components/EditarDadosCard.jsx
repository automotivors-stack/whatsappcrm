"use client";

// Janela "Editar dados do card": empresa, contato, telefone, e-mail, documento e as respostas do diagnóstico.
// Envia só o que mudou. Regras no servidor: services/editarCard.js.

import { useEffect, useId, useState } from "react";
import { editarDadosCard } from "../lib/apiLeads.js";
import { formatarTelefone } from "../lib/telefone.js";

const CAMPO = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30";

const GRUPOS = [
  ["Contato", [
    ["empresa", "Empresa", { obrigatorio: true }],
    ["nome_contato", "Nome do contato"],
    ["telefone", "Telefone (WhatsApp)", { tipo: "tel", dica: "(11) 99999-9999" }],
    ["email", "E-mail", { tipo: "email" }],
    ["documento", "CPF ou CNPJ"],
    ["tipo_pessoa", "PJ ou PF"],
  ]],
  ["Diagnóstico", [
    ["descricao_negocio", "Descrição do negócio"],
    ["volume_mensal", "Volume mensal de vendas"],
    ["ticket_medio", "Ticket médio"],
    ["metodos_pagamento", "Métodos de pagamento de interesse"],
    ["onde_opera_hoje", "Parceiro atual"],
    ["taxas_atuais", "Taxas que paga hoje"],
    ["limite_por_venda", "Limite por venda"],
    ["limite_saque_diario", "Limite de saque diário"],
    ["tipo_integracao", "Integração (API ou checkout)"],
  ]],
];

function valoresDoCard(lead) {
  const telefone = lead.whatsapp_contato ?? lead.phone_number ?? "";
  return {
    empresa: lead.nome_ou_razao_social ?? "",
    nome_contato: lead.nome_contato ?? "",
    telefone: telefone ? formatarTelefone(telefone) : "",
    email: lead.email_contato ?? "",
    documento: lead.documento ?? "",
    tipo_pessoa: lead.tipo_pessoa ?? "",
    descricao_negocio: lead.descricao_negocio ?? "",
    volume_mensal: lead.volume_mensal ?? "",
    ticket_medio: lead.ticket_medio ?? "",
    metodos_pagamento: lead.metodos_pagamento ?? "",
    onde_opera_hoje: lead.onde_opera_hoje ?? "",
    taxas_atuais: lead.taxas_atuais ?? "",
    limite_por_venda: lead.limite_por_venda ?? "",
    limite_saque_diario: lead.limite_saque_diario ?? "",
    tipo_integracao: lead.tipo_integracao ?? "",
  };
}

/** @param {{ lead: object, onFechar: () => void, onSalvo: (lead: object) => void }} props */
export default function EditarDadosCard({ lead, onFechar, onSalvo }) {
  const id = useId();
  const [inicial] = useState(() => valoresDoCard(lead));
  const [v, setV] = useState(inicial);
  const [erros, setErros] = useState({});
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const fechar = (e) => e.key === "Escape" && !ocupado && onFechar();
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [ocupado, onFechar]);

  const mudados = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== inicial[k]));

  async function salvar(ev) {
    ev.preventDefault();
    if (!Object.keys(mudados).length) return onFechar();
    if (v.empresa.trim().length < 2) {
      setErros({ empresa: "Informe a empresa." });
      return undefined;
    }
    setOcupado(true);
    setMensagem("");
    try {
      onSalvo(await editarDadosCard(lead.id, mudados));
    } catch (e) {
      setErros(e.dados?.erros ?? {});
      setMensagem(e.message);
      setOcupado(false);
    }
    return undefined;
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4">
      <button type="button" aria-label="Fechar" onClick={() => !ocupado && onFechar()} className="absolute inset-0 bg-slate-900/40" />
      <form onSubmit={salvar} noValidate role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`} className="relative my-4 w-full max-w-3xl rounded-lg bg-slate-50 shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <h2 id={`${id}-titulo`} className="font-semibold text-slate-900">Editar dados do card</h2>
          <button type="button" onClick={onFechar} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm">Fechar</button>
        </div>
        <div className="flex flex-col gap-4 p-4">
          {GRUPOS.map(([titulo, campos]) => (
            <fieldset key={titulo} className="rounded-lg border border-slate-200 bg-white p-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">{titulo}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                {campos.map(([campo, rotulo, op = {}]) => (
                  <div key={campo}>
                    <label htmlFor={`${id}-${campo}`} className="text-sm font-medium text-slate-700">
                      {rotulo}{op.obrigatorio && <span className="text-red-700"> *</span>}
                    </label>
                    <input
                      id={`${id}-${campo}`} type={op.tipo ?? "text"} value={v[campo]} placeholder={op.dica} autoComplete="off"
                      onChange={(e) => { setV((x) => ({ ...x, [campo]: e.target.value })); setErros((x) => ({ ...x, [campo]: undefined })); }}
                      aria-invalid={erros[campo] ? true : undefined} aria-describedby={erros[campo] ? `${id}-${campo}-erro` : undefined}
                      className={CAMPO}
                    />
                    {erros[campo] && <p id={`${id}-${campo}-erro`} className="mt-1 text-xs font-medium text-red-700">{erros[campo]}</p>}
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
          <p className="text-xs text-slate-500">
            O telefone é o de contato (capa do card e envios pelo painel). A conversa com o bot continua no número que falou com ele.
          </p>
          {mensagem && <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{mensagem}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onFechar} disabled={ocupado} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm">Cancelar</button>
            <button type="submit" disabled={ocupado} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {ocupado ? "Salvando…" : `Salvar${Object.keys(mudados).length ? ` (${Object.keys(mudados).length})` : ""}`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
