// GET /api/diagnostico/openwa → página que testa, de dentro da Vercel, o caminho até o OpenWA (o mesmo que o bot usa para
// responder) e mostra o motivo exato da falha: DNS, conexão recusada, tempo esgotado, certificado (07/12/2026, depois do
// "fetch failed" que deixou o bot mudo). Protegida pelo proxy.js; nunca mostra a chave da API nem o id da sessão.

import { lookup } from "node:dns/promises";
import { motivoRede } from "../../../../lib/motivoRede.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const escapar = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function pagina(ok, linhas) {
  const cor = ok ? "#166534" : "#991b1b";
  const fundo = ok ? "#f0fdf4" : "#fef2f2";
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Diagnóstico do OpenWA</title></head>
<body style="font-family:system-ui,sans-serif;max-width:44rem;margin:2rem auto;padding:0 1rem;color:#0B1F44">
<h1 style="font-size:1.4rem">Diagnóstico: CRM → OpenWA</h1>
<div style="border:1px solid ${cor};background:${fundo};color:${cor};border-radius:8px;padding:1rem;font-weight:600">${ok ? "✅ O CRM alcança o OpenWA." : "❌ O CRM não alcança o OpenWA."}</div>
<ul style="line-height:1.6">${linhas.map((l) => `<li>${escapar(l)}</li>`).join("")}</ul>
<p style="color:#475569;font-size:.9rem">Recarregue a página para testar de novo.</p>
</body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

export async function GET() {
  const base = process.env.OPENWA_BASE_URL;
  if (!base) return pagina(false, ["OPENWA_BASE_URL não está configurada na Vercel (Settings → Environment Variables)."]);
  let url;
  try {
    url = new URL(base);
  } catch {
    return pagina(false, ["OPENWA_BASE_URL não é um endereço válido. Deve ser algo como https://openwa.seudominio.com.br"]);
  }
  const linhas = [`Endereço configurado: ${url.origin}`];
  try {
    const ips = await lookup(url.hostname, { all: true });
    linhas.push(`DNS: ${ips.map((i) => i.address).join(", ")}`);
  } catch (e) {
    linhas.push(`DNS falhou: ${e?.code ?? e?.message}`);
    return pagina(false, linhas);
  }
  const inicio = Date.now();
  try {
    const r = await fetch(`${url.origin}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    linhas.push(`Resposta: código ${r.status} em ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
    return pagina(r.status < 500, linhas);
  } catch (e) {
    const m = motivoRede(e);
    console.error(`[diagnostico-openwa] falhou (${m.codigo})`);
    linhas.push(`Motivo: ${m.texto}`, `Código: ${m.codigo}`, `Tempo até falhar: ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
    return pagina(false, linhas);
  }
}
