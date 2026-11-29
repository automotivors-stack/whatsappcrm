// DELETE /api/compromissos/:id → cancela o compromisso (some da ficha; o evento na agenda o consultor apaga lá).
// Protegido pelo proxy.js (usuário e senha do consultor).

import { getDb } from "../../../../lib/db.js";
import { respostaErro } from "../../../../lib/respostaApi.js";
import { cancelarCompromisso } from "../../../../services/compromissos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_request, { params }) {
  try {
    return Response.json(await cancelarCompromisso(getDb(), (await params).id));
  } catch (e) {
    return respostaErro(e, "DELETE /api/compromissos/[id]");
  }
}
