// GET  /api/contatos-pausados            → { contatos: [...] }  contatos com a IA pausada
// POST /api/contatos-pausados { telefone, acao? } → acao "reativar" (padrão) volta a IA; "pausar" pausa a IA de qualquer
//      número; "reiniciar" apaga a conversa de um número sem card (na próxima mensagem, boas-vindas de novo)
// Só o consultor (HTTP Basic, proxy.js).

import { getDb } from "../../../lib/db.js";
import { lerJson, respostaErro } from "../../../lib/respostaApi.js";
import { listarContatosPausados, pausarNumero, reativarContato, reiniciarConversa } from "../../../services/contatosPausados.js";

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
    const entrada = await lerJson(request);
    const acoes = { reativar: reativarContato, pausar: pausarNumero, reiniciar: reiniciarConversa };
    const acao = acoes[entrada?.acao ?? "reativar"];
    if (!acao) return Response.json({ error: "Ação inválida." }, { status: 400 });
    return Response.json(await acao(getDb(), entrada));
  } catch (e) {
    return respostaErro(e, "POST /api/contatos-pausados");
  }
}
