// POST /api/webhooks/site  (rota pública no proxy.js; a autorização é a chave do site, conferida aqui)
//   Cabeçalhos: Authorization: Bearer <SITE_LEADS_CHAVE> · Content-Type: application/json
//   Corpo: { nome, empresa, email, telefone, horario, contato, origem?, estimativa?, faixa?, dor?, recebidoEm? }
//   → 201 { id, novo, avisado }  card em "Contato Recebido" (ou pedido anotado no card que já existia)
//   Erros { error }: 401 chave errada · 429 muitas chaves erradas · 503 SITE_LEADS_CHAVE não configurada · 400/415 corpo.
// Detalhes: services/leadSite.js e docs/api-leads.md.

import { getDb } from "../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../lib/respostaApi.js";
import { MIN_CHAVE_SITE, chaveSiteValida, receberLeadSite } from "../../../../services/leadSite.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Depois de 10 chaves erradas do mesmo IP em 15 minutos, recusa esse IP até a janela passar (memória da instância).
const MAX_FALHAS = 10;
const JANELA_MS = 15 * 60_000;
const falhas = new Map();

function ipDe(request) {
  const h = request.headers;
  return (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "desconhecido").trim();
}

export async function POST(request) {
  const chave = process.env.SITE_LEADS_CHAVE ?? "";
  if (chave.length < MIN_CHAVE_SITE) {
    console.error("[POST /api/webhooks/site] SITE_LEADS_CHAVE não configurada");
    return Response.json({ error: "Integração não configurada." }, { status: 503 });
  }
  const ip = ipDe(request);
  const agora = Date.now();
  const f = falhas.get(ip);
  if (f && agora - f.desde > JANELA_MS) falhas.delete(ip);
  else if (f && f.n >= MAX_FALHAS) {
    return Response.json({ error: "Muitas tentativas. Espere 15 minutos." }, { status: 429, headers: { "Retry-After": "900" } });
  }
  if (!chaveSiteValida(request.headers.get("authorization"), chave)) {
    const atual = falhas.get(ip);
    if (!atual) falhas.set(ip, { n: 1, desde: agora });
    else atual.n += 1;
    if (falhas.size > 10_000) falhas.clear();
    return Response.json({ error: "Acesso restrito." }, { status: 401 });
  }
  try {
    const corpo = await lerJson(request);
    return Response.json(await receberLeadSite(getDb(), corpo), { status: 201 });
  } catch (e) {
    return respostaErro(e, "POST /api/webhooks/site");
  }
}
