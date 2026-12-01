// Endereço oficial do site (SEO, 01/12/2026): base do canonical, do sitemap, do robots.txt e dos dados estruturados.
// Configuração: SITE_URL no ambiente; o padrão é o domínio de produção. Sem barra no fim.

export const URL_SITE = String(process.env.SITE_URL || "https://www.letstouchbase.com.br").replace(/\/+$/, "");

/** Páginas públicas que o Google deve indexar (as demais são privadas ou noindex). */
export const PAGINAS_INDEXAVEIS = ["/", "/privacidade"];
