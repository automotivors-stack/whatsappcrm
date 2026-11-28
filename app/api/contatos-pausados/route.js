// GET  /api/contatos-pausados            → { contatos: [...] }  contatos com a IA pausada
// POST /api/contatos-pausados { telefone } → reativa a IA do contato
// Só o consultor (HTTP Basic, proxy.js).

import { getDb } from "../../../lib/db.js";
import { lerJson, respostaErro } from "../../../lib/respostaApi.js";
import { listarContatosPausados, reativarContato } from "../../../services/contatosPausados.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ contatos: await listarContatosPausados(getDb()) });
  } catch (e) {
    return respostaErro(e, "GET /api/contatos-pausados");
  }
}

export async function POST(request) {
  try {
    return Response.json(await reativarContato(getDb(), await lerJson(request)));
  } catch (e) {
    return respostaErro(e, "POST /api/contatos-pausados");
  }
}
