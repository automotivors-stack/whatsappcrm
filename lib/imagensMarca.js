// Ícone do site e imagem de compartilhamento PROVISÓRIOS (SEO, 01/12/2026, aprovado pelo consultor): só o nome em texto,
// nas cores da marca, sem desenhar logotipo (o manual da marca proíbe; ainda não há arquivo vetorial final).
// Quando o logo oficial existir, troque estes arquivos (app/icon.js, app/apple-icon.js, app/opengraph-image.js).

export const NAVY = "#0B1F44";
export const VERDE = "#22C55E";
export const AZUL = "#2563EB";
export const NUVEM = "#F8FAFC";

/** "L" branco com o ponto verde (o mesmo ponto do nome no site), em fundo navy. */
export function ladrilhoIcone(tamanho) {
  return {
    type: "div",
    props: {
      style: {
        width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
        background: NAVY, borderRadius: Math.round(tamanho * 0.22), color: "white",
        fontSize: Math.round(tamanho * 0.68), fontWeight: 800, letterSpacing: "-0.04em",
      },
      children: [
        { type: "span", props: { children: "L" } },
        { type: "span", props: { style: { color: VERDE }, children: "." } },
      ],
    },
  };
}
