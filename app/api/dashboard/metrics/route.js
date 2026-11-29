// GET /api/dashboard/metrics?periodo=mes|60d|90d|120d|tudo|personalizado[&de=AAAA-MM-DD&ate=AAAA-MM-DD]
// Funil/conversão seguem o período; carteira, TPV, lucro e MED são o retrato atual.
// Protegido pelo proxy.js (usuário e senha do consultor).

import { getDb } from "../../../../lib/db.js";
import { respostaErro } from "../../../../lib/respostaApi.js";
import { obterMetricas } from "../../../../services/dashboard.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const q = new URL(request.url).searchParams;
    return Response.json(await obterMetricas(getDb(), {
      periodo: q.get("periodo") || "mes",
      de: q.get("de") || undefined,
      ate: q.get("ate") || undefined,
    }));
  } catch (e) {
    return respostaErro(e, "GET /api/dashboard/metrics");
  }
}
