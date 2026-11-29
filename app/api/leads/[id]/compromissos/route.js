// GET  /api/leads/:id/compromissos → [ compromissos não cancelados ]
// POST /api/leads/:id/compromissos { titulo, inicio: "AAAA-MM-DDTHH:MM" (Brasília), duracao_min?, local?, notas? } → 201
// Protegido pelo proxy.js (usuário e senha do consultor).

import { getDb } from "../../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../../lib/respostaApi.js";
import { criarCompromisso, listarCompromissos } from "../../../../../services/compromissos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  try {
    return Response.json(await listarCompromissos(getDb(), (await params).id));
  } catch (e) {
    return respostaErro(e, "GET /api/leads/[id]/compromissos");
  }
}

export async function POST(request, { params }) {
  try {
    return Response.json(await criarCompromisso(getDb(), (await params).id, await lerJson(request)), { status: 201 });
  } catch (e) {
    return respostaErro(e, "POST /api/leads/[id]/compromissos");
  }
}
