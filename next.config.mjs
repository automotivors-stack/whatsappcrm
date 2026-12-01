/** @type {import('next').NextConfig} */

// Cabeçalhos de segurança em todas as páginas (revisão de segurança, 29/11/2026):
//  - ninguém exibe o site dentro de outro site (clickjacking): frame-ancestors 'none' + X-Frame-Options;
//  - o navegador não "adivinha" tipo de arquivo; referência só com a origem para fora do site;
//  - câmera, microfone e localização desligados; HTTPS obrigatório por 2 anos (HSTS).
// Sem CSP de scripts por enquanto: a landing usa WebGL/GSAP e estilos embutidos; um CSP completo exige revisão própria.
export const CABECALHOS_SEGURANCA = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig = {
  // O cliente do libSQL tem binário nativo: fica fora do bundle do servidor.
  serverExternalPackages: ["@libsql/client", "libsql"],
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: CABECALHOS_SEGURANCA },
      // SEO (01/12/2026): o endereço oficial é o domínio próprio. O *.vercel.app (produção e prévias) mostra o mesmo
      // conteúdo; para não virar página duplicada no Google, ele pede para não ser indexado.
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?<host>.*)\\.vercel\\.app" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
