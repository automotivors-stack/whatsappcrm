// sitemap.xml (SEO, 01/12/2026): só as páginas públicas e indexáveis, com o endereço oficial (www).
import { URL_SITE } from "../content/site.js";
import { ATUALIZADA_EM, RASCUNHO } from "../content/privacidade.js";

/** "29/11/2026" → Date (meio-dia UTC, sem depender do fuso). */
const deDataBR = (t) => {
  const [d, m, a] = String(t).split("/").map(Number);
  return new Date(Date.UTC(a, m - 1, d, 12));
};

export default function sitemap() {
  const paginas = [{ url: `${URL_SITE}/`, changeFrequency: "monthly", priority: 1 }];
  if (!RASCUNHO) {
    paginas.push({ url: `${URL_SITE}/privacidade`, lastModified: deDataBR(ATUALIZADA_EM), changeFrequency: "yearly", priority: 0.3 });
  }
  return paginas;
}
