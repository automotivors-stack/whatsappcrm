// POST /api/leads/:id/apagar { confirmacao: "<nome da empresa do card>" } → 200 { apagado, itens }
// Apaga todos os dados do cliente (LGPD). Protegido pelo proxy.js (senha do consultor) e por JSON obrigatório (anti-CSRF).

import { getDb } from "../../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../../lib/respostaApi.js";
import { apagarDadosCliente } from "../../../../../services/apagarCliente.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  try {
    return Response.json(await apagarDadosCliente(getDb(), (await params).id, await lerJson(request)));
  } catch (e) {
    return respostaErro(e, "POST /api/leads/[id]/apagar");
  }
}
