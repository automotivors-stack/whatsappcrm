// Ícone para a tela inicial do celular (Apple) provisório: lib/imagensMarca.js.
import { ImageResponse } from "next/og";
import { ladrilhoIcone } from "../lib/imagensMarca.js";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function IconeApple() {
  return new ImageResponse(ladrilhoIcone(180), size);
}
