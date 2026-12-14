"use client";

// Telefone do cliente no cabeçalho da ficha, com botão de copiar (contato manual pelo WhatsApp do celular).
import { useEffect, useState } from "react";
import { formatarTelefone, telefoneParaCopiar } from "../lib/telefone.js";

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Navegador sem a API (ou sem permissão): cópia pelo jeito antigo.
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(campo);
    return ok;
  }
}

export default function CopiarTelefone({ telefone }) {
  const [estado, setEstado] = useState(null); // null | "ok" | "falha"
  useEffect(() => {
    if (!estado) return undefined;
    const t = setTimeout(() => setEstado(null), 2000);
    return () => clearTimeout(t);
  }, [estado]);

  const texto = telefoneParaCopiar(telefone);
  if (!texto) return null;
  const legivel = formatarTelefone(telefone);

  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-800">
      <span aria-hidden="true">📞</span>
      <span className="whitespace-nowrap font-medium tabular-nums select-all">{legivel}</span>
      <button
        type="button"
        onClick={async () => setEstado((await copiar(texto)) ? "ok" : "falha")}
        aria-label={`Copiar telefone ${legivel}`}
        title="Copiar o número para colar no WhatsApp"
        className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {estado === "ok" ? "✓ Copiado" : "📋 Copiar"}
      </button>
      <span role="status" aria-live="polite" className="text-xs text-red-700">
        {estado === "falha" ? "Não deu para copiar; selecione o número e copie." : ""}
      </span>
    </p>
  );
}
