// Limpeza diária (services/limpeza.js), chamada pelo Cron da Vercel (vercel.json).
// A Vercel manda "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET configurado, recusa (falha fechada).
// Rota pública no proxy.js (o cron não tem a senha do consultor); a proteção é este segredo.

import { getDb } from "../../../../lib/db.js";
import { recusaCron } from "../../../../lib/cron.js";
import { limparDadosAntigos } from "../../../../services/limpeza.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const recusa = recusaCron(request, "limpeza");
  if (recusa) return recusa;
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
