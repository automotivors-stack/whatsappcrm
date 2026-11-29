// POST /api/contas-clientes/:id  { decisao: "liberar" | "recusar", oportunidadeId?: number }
// Só o consultor (HTTP Basic, proxy.js). → 200 { conta } | 404 { error }

import { getDb } from "../../../../lib/db.js";
import { lerJson, respostaErro } from "../../../../lib/respostaApi.js";
import { avisarAcessoLiberado, decidirConta } from "../../../../services/contasClientes.js";
import { emailConfigurado } from "../../../../lib/emailsCliente.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  try {
    // Com o Resend configurado, quem é liberado recebe o e-mail "seu acesso foi liberado".
    const conta = await decidirConta(getDb(), (await params).id, await lerJson(request), {
      avisar: emailConfigurado() ? avisarAcessoLiberado : undefined,
    });
    return Response.json({ conta });
  } catch (e) {
    return respostaErro(e, "POST /api/contas-clientes/[id]");
  }
}
