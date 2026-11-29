// Marcador do próximo contato (bolinha + texto: o estado nunca é só cor). Regras em lib/proximoContato.js.

import { estadoContato } from "../lib/proximoContato.js";

export const CORES_MARCADOR = {
  verde: { bolinha: "bg-[#22C55E]", texto: "border-emerald-300 bg-emerald-50 text-emerald-900" },
  amarelo: { bolinha: "bg-amber-400", texto: "border-amber-300 bg-amber-50 text-amber-950" },
  vermelho: { bolinha: "bg-red-600", texto: "border-red-300 bg-red-50 text-red-900" },
  cinza: { bolinha: "bg-slate-400", texto: "border-slate-300 bg-slate-50 text-slate-700" },
};

/** Só a bolinha (canto do card). O texto equivalente vai no rótulo. */
export function Bolinha({ cor, titulo }) {
  return (
    <span
      role="img"
      aria-label={titulo}
      title={titulo}
      className={`inline-block h-3 w-3 shrink-0 rounded-full ring-2 ring-white ${CORES_MARCADOR[cor].bolinha}`}
    />
  );
}

/** Rótulo com a situação: "Hoje 14:00", "Atrasado 2 dias", "02/12 09:00", "Definir contato". */
export function RotuloContato({ valor, agora }) {
  const e = estadoContato(valor, agora);
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium ${CORES_MARCADOR[e.cor].texto}`}>
      {e.rotulo}
    </span>
  );
}
