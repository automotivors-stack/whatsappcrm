// POST   /api/leads/:id/perda  { motivos: string[], justificativa? } → marca o cliente como perdido
// DELETE /api/leads/:id/perda                                       → reabre (volta ao Kanban na mesma fase)
// Protegido pelo proxy.js (usuário e senha do consultor).

import { getDb } from "../../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../../lib/respostaApi.js";
import { marcarPerdido, reabrirPerdido } from "../../../../../services/perdas.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  try {
    return Response.json(await marcarPerdido(getDb(), (await params).id, await lerJson(request)));
  } catch (e) {
    return respostaErro(e, "POST /api/leads/[id]/perda");
  }
}

export async function DELETE(_request, { params }) {
  try {
    return Response.json(await reabrirPerdido(getDb(), (await params).id));
  } catch (e) {
    return respostaErro(e, "DELETE /api/leads/[id]/perda");
  }
}
