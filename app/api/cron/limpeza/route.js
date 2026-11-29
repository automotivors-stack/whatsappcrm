// Limpeza diária (services/limpeza.js), chamada pelo Cron da Vercel (vercel.json).
// A Vercel manda "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET configurado, recusa (falha fechada).
// Rota pública no proxy.js (o cron não tem a senha do consultor); a proteção é este segredo.

import { timingSafeEqual } from "node:crypto";
import { getDb } from "../../../../lib/db.js";
import { limparDadosAntigos } from "../../../../services/limpeza.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function autorizado(cabecalho, segredo) {
  if (!segredo || !cabecalho) return false;
  const a = Buffer.from(String(cabecalho));
  const b = Buffer.from(`Bearer ${segredo}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) {
    console.error("[limpeza] CRON_SECRET não configurado; limpeza não executada");
    return Response.json({ error: "Limpeza não configurada." }, { status: 503 });
  }
  if (!autorizado(request.headers.get("authorization"), segredo)) {
    return Response.json({ error: "Acesso restrito." }, { status: 401 });
  }
  try {
    const r = await limparDadosAntigos(getDb());
    // Só contagens no log: nenhum dado de cliente.
    console.info(`[limpeza] ${r.total} registro(s) apagado(s) com mais de ${r.dias} dias: ${JSON.stringify(r.itens)}`);
    return Response.json(r);
  } catch (e) {
    console.error(`[limpeza] falhou: ${e?.message ?? e}`);
    return Response.json({ error: "Falha na limpeza." }, { status: 500 });
  }
}
