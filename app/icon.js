// Ícone da aba (favicon) provisório: lib/imagensMarca.js.
import { ImageResponse } from "next/og";
import { ladrilhoIcone } from "../lib/imagensMarca.js";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icone() {
  return new ImageResponse(ladrilhoIcone(32), size);
}
