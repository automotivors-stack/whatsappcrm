// Imagem de compartilhamento (WhatsApp, redes sociais, Google) provisória: só texto nas cores da marca (lib/imagensMarca.js).
import { ImageResponse } from "next/og";
import { AZUL, NAVY, NUVEM, VERDE } from "../lib/imagensMarca.js";

export const alt = "Let's Touch Base. · CRM para WhatsApp com IA";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function ImagemCompartilhamento() {
  return new ImageResponse(
    {
      type: "div",
      props: {
        style: {
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center",
          padding: "80px 96px", background: NAVY, color: NUVEM,
        },
        children: [
          { type: "div", props: { style: { fontSize: 30, fontWeight: 700, letterSpacing: "0.28em", color: "#8FB3FF" }, children: "CRM PARA WHATSAPP COM IA" } },
          {
            type: "div",
            props: {
              style: { display: "flex", marginTop: 24, fontSize: 112, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1 },
              children: [
                { type: "span", props: { children: "Let’s Touch Base" } },
                { type: "span", props: { style: { color: VERDE }, children: "." } },
              ],
            },
          },
          { type: "div", props: { style: { marginTop: 36, fontSize: 36, color: "#CBD5E1", maxWidth: 900, lineHeight: 1.3 }, children: "Conversas viram oportunidades: IA no WhatsApp, funil de vendas em Kanban e sua operação comercial em um só lugar." } },
          { type: "div", props: { style: { marginTop: 48, width: 160, height: 6, borderRadius: 3, background: AZUL } } },
        ],
      },
    },
    size,
  );
}
