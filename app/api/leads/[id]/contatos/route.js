// GET  /api/leads/:id/contatos → histórico de contatos do card (mais recentes primeiro)
// POST /api/leads/:id/contatos { canal, anotacao?, proximo_contato_em: "AAAA-MM-DDTHH:MM" (Brasília) } → 201
// Protegido pelo proxy.js (usuário e senha do consultor).

import { getDb } from "../../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../../lib/respostaApi.js";
import { listarContatosRegistrados, registrarContato } from "../../../../../services/contatosRegistrados.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  try {
    return Response.json(await listarContatosRegistrados(getDb(), (await params).id));
  } catch (e) {
    return respostaErro(e, "GET /api/leads/[id]/contatos");
  }
}

export async function POST(request, { params }) {
  try {
    return Response.json(await registrarContato(getDb(), (await params).id, await lerJson(request)), { status: 201 });
  } catch (e) {
    return respostaErro(e, "POST /api/leads/[id]/contatos");
  }
}
