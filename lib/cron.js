// Autorização das rotas do Cron da Vercel: "Authorization: Bearer <CRON_SECRET>", comparado em tempo constante.

import { timingSafeEqual } from "node:crypto";

export function autorizado(cabecalho, segredo) {
  if (!segredo || !cabecalho) return false;
  const a = Buffer.from(String(cabecalho));
  const b = Buffer.from(`Bearer ${segredo}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Resposta de recusa, ou null quando a chamada pode seguir. Sem CRON_SECRET configurado, recusa (falha fechada). */
export function recusaCron(request, rotulo) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) {
    console.error(`[${rotulo}] CRON_SECRET não configurado; rotina não executada`);
    return Response.json({ error: "Rotina não configurada." }, { status: 503 });
  }
  if (!autorizado(request.headers.get("authorization"), segredo)) return Response.json({ error: "Acesso restrito." }, { status: 401 });
  return null;
}
