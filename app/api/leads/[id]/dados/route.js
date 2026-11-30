// PATCH /api/leads/:id/dados { empresa?, telefone?, email?, nome_contato?, documento?, ...diagnóstico } → 200 {card}
// Edição dos dados do card (services/editarCard.js). Protegido pelo proxy.js (senha do consultor) e JSON obrigatório.

import { getDb } from "../../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../../lib/respostaApi.js";
import { editarDadosCard } from "../../../../../services/editarCard.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request, { params }) {
  try {
    return Response.json(await editarDadosCard(getDb(), (await params).id, await lerJson(request)));
  } catch (e) {
    return respostaErro(e, "PATCH /api/leads/[id]/dados");
  }
}
