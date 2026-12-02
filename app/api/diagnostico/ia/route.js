// GET /api/diagnostico/ia → página simples que testa a IA na hora e diz, em português, se está funcionando ou o motivo
// provável da falha (lib/motivoFalhaIA.js). Protegida pelo proxy.js (senha do consultor); nunca mostra a chave.
// Faz uma chamada real e pequena ao modelo (custa centavos), com a mesma configuração do bot.

import { MODELO_PADRAO, camposObrigatorios, chamarClaude, montarEntrada } from "../../../../services/aiDiagnosticService.js";
import { motivoFalhaIA } from "../../../../lib/motivoFalhaIA.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const escapar = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function pagina(ok, linhas) {
  const cor = ok ? "#166534" : "#991b1b";
  const fundo = ok ? "#f0fdf4" : "#fef2f2";
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Diagnóstico da IA</title></head>
<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#0B1F44">
<h1 style="font-size:1.4rem">Diagnóstico da IA do bot</h1>
<div style="border:1px solid ${cor};background:${fundo};color:${cor};border-radius:8px;padding:1rem;font-weight:600">${ok ? "✅ A IA está funcionando." : "❌ A IA não respondeu."}</div>
<ul style="line-height:1.6">${linhas.map((l) => `<li>${escapar(l)}</li>`).join("")}</ul>
<p style="color:#475569;font-size:.9rem">Recarregue a página para testar de novo. Depois de resolver, reative os contatos pausados no Kanban.</p>
</body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

export async function GET() {
  const modelo = process.env.AGENTE_MODELO || MODELO_PADRAO;
  if (!process.env.ANTHROPIC_API_KEY) {
    return pagina(false, ["ANTHROPIC_API_KEY não está configurada na Vercel (Settings → Environment Variables)."]);
  }
  const inicio = Date.now();
  try {
    await chamarClaude({
      entrada: montarEntrada({
        historico: [{ role: "user", content: "Oi, quero saber sobre meios de pagamento." }],
        dados: {},
        faltando: camposObrigatorios(),
        secundarios: [],
        modo: "diagnostico",
      }),
    });
    return pagina(true, [`Modelo: ${modelo}`, `Respondeu em ${((Date.now() - inicio) / 1000).toFixed(1)} s.`]);
  } catch (e) {
    const m = motivoFalhaIA(e);
    console.error(`[diagnostico-ia] falhou (${m.codigo}): ${e?.message ?? e}`);
    return pagina(false, [`Motivo provável: ${m.texto}`, `Modelo: ${modelo}`, `Código do erro: ${e?.status ?? "sem código"}`]);
  }
}
