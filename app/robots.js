// robots.txt (SEO, 01/12/2026): libera o site público e aponta o sitemap. As áreas privadas (painel e API) respondem
// 401 de qualquer forma; aqui só evitamos que o Google gaste rastreio nelas. As telas da área do cliente têm noindex
// próprio e ficam rastreáveis para o Google ver esse noindex.
import { URL_SITE } from "../content/site.js";

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/kanban", "/dashboard"] }],
    sitemap: `${URL_SITE}/sitemap.xml`,
    host: URL_SITE,
  };
}
