// Aviso diário dos contatos do dia no WhatsApp do consultor (services/lembreteContatos.js), pelo Cron da Vercel
// (vercel.json, 11:00 UTC = 8h em Brasília; no plano Hobby a Vercel pode disparar em qualquer minuto dessa hora).
// Mesma proteção da limpeza: CRON_SECRET; sem ele, recusa.

import { getDb } from "../../../../lib/db.js";
import { recusaCron } from "../../../../lib/cron.js";
import { enviarLembreteDiario } from "../../../../services/lembreteContatos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const recusa = recusaCron(request, "lembrete");
  if (recusa) return recusa;
  try {
    const r = await enviarLembreteDiario(getDb());
    // Só contagens no log.
    console.info(`[lembrete] atrasados ${r.atrasados}, hoje ${r.hoje}, enviado: ${r.enviado}`);
    return Response.json(r);
  } catch (e) {
    console.error(`[lembrete] falhou: ${e?.message ?? e}`);
    return Response.json({ error: "Falha no aviso diário." }, { status: 500 });
  }
}
