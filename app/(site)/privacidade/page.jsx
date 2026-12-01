// Política de Privacidade (content/privacidade.js). Pública: "/privacidade" está em ROTAS_PUBLICAS (proxy.js); com
// RASCUNHO = true o proxy volta a exigir a senha do painel. Não lê banco nem dados do CRM.

import { Moldura } from "../../../components/cliente/Moldura.jsx";
import { ATUALIZADA_EM, RASCUNHO, SECOES } from "../../../content/privacidade.js";

export const metadata = {
  title: "Política de Privacidade · Let's Touch Base.",
  description: "Como a Let's Touch Base trata os dados de quem visita o site, conversa pelo WhatsApp ou usa a área do cliente, conforme a LGPD.",
  alternates: { canonical: "/privacidade" },
  robots: { index: !RASCUNHO },
};

/** Destaca os marcadores [preencher], [confirmar] e [revisar…] para a revisão. */
function Texto({ children }) {
  const partes = String(children).split(/(\[[^\]]+\])/g);
  return partes.map((p, i) =>
    /^\[[^\]]+\]$/.test(p) ? (
      <mark key={i} className="rounded bg-amber-100 px-1 text-amber-950">{p}</mark>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

export default function Privacidade() {
  return (
    <Moldura largura="max-w-3xl">
      {RASCUNHO && (
        <p role="note" className="mb-8 rounded-[8px] border border-amber-300 bg-amber-100 px-4 py-3 text-sm font-medium text-amber-950">
          RASCUNHO PARA REVISÃO. Esta página ainda não é pública. Os trechos marcados precisam ser preenchidos ou
          confirmados pela empresa (de preferência com um advogado) antes da publicação.
        </p>
      )}
      <h1 className="font-ltb-titulo text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">Política de Privacidade</h1>
      <p className="mt-2 text-sm text-slate-400">Atualizada em {ATUALIZADA_EM}</p>

      <div className="mt-10 grid gap-10">
        {SECOES.map((s) => (
          <section key={s.titulo} aria-labelledby={`sec-${s.titulo}`}>
            <h2 id={`sec-${s.titulo}`} className="font-ltb-titulo text-xl font-bold">{s.titulo}</h2>
            {s.paragrafos?.map((p) => (
              <p key={p} className="mt-3 leading-relaxed text-slate-200"><Texto>{p}</Texto></p>
            ))}
            {s.itens && (
              <ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-slate-200">
                {s.itens.map((it) => <li key={it}><Texto>{it}</Texto></li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </Moldura>
  );
}
