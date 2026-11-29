// GET /api/compromissos/:id/ics → arquivo .ics (Outlook, Apple, Google) para importar na agenda.
// Protegido pelo proxy.js (usuário e senha do consultor).

import { getDb } from "../../../../../lib/db.js";
import { respostaErro } from "../../../../../lib/respostaApi.js";
import { icsDoCompromisso } from "../../../../../services/compromissos.js";
import { validarId } from "../../../../../services/leads.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  try {
    const id = validarId((await params).id);
    return new Response(await icsDoCompromisso(getDb(), id), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="compromisso-${id}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return respostaErro(e, "GET /api/compromissos/[id]/ics");
  }
}
