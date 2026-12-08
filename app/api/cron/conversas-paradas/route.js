// A cada 5 min (vercel.json, plano Pro): pergunta ao consultor, no WhatsApp dele, o que fazer com cada conversa parada
// (services/analiseConversa.js). Mesma proteção das outras rotinas: CRON_SECRET; sem ele, recusa.

import { recusaCron } from "../../../../lib/cron.js";
import { contextoPadrao } from "../../../../services/processarMensagem.js";
import { configAnalise, perguntarConversasParadas } from "../../../../services/analiseConversa.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const recusa = recusaCron(request, "analise");
  if (recusa) return recusa;
  try {
    const r = await perguntarConversasParadas(contextoPadrao(), configAnalise());
    if (r.paradas) console.info(`[analise] conversas paradas: ${r.paradas}, perguntas enviadas: ${r.perguntadas}`);
    return Response.json(r);
  } catch (e) {
    console.error(`[analise] rodada falhou: ${e?.message ?? e}`);
    return Response.json({ error: "Falha ao verificar conversas paradas." }, { status: 500 });
  }
}
