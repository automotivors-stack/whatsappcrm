// Landing pública da Let's Touch Base. (GET "/" liberado no proxy.js; não lê banco nem dados do CRM).
// Hero, problema, pilares, "o que muda", plataforma (prévia) e, por último, o formulário de diagnóstico.

import LandingHeader from "../../components/landing/LandingHeader.jsx";
import CinematicHero from "../../components/landing/CinematicHero.jsx";
import ProblemaNarrativa from "../../components/landing/ProblemaNarrativa.jsx";
import PilaresRoda from "../../components/landing/PilaresRoda.jsx";
import OperacaoParede from "../../components/landing/OperacaoParede.jsx";
import ProximasEtapas from "../../components/landing/ProximasEtapas.jsx";
import FormularioDiagnostico from "../../components/landing/FormularioDiagnostico.jsx";
import SobreExpressao from "../../components/landing/SobreExpressao.jsx";
import RodapeLanding from "../../components/landing/RodapeLanding.jsx";
import WhatsAppFlutuante from "../../components/landing/WhatsAppFlutuante.jsx";
import { EMPRESA } from "../../content/empresa.js";
import { URL_SITE } from "../../content/site.js";

// SEO (01/12/2026, aprovado pelo consultor): só termos do que a plataforma entrega hoje. Fora, de propósito: "WhatsApp
// Business API" (a conexão é pelo WhatsApp Web, via OpenWA), "multiatendimento", "grátis" e "melhor".
const TITULO = "CRM para WhatsApp com IA e funil de vendas | Let's Touch Base";
const DESCRICAO =
  "CRM integrado ao WhatsApp: a IA qualifica cada contato, você aprova e o lead entra no funil de vendas em Kanban, com propostas e operação no mesmo lugar.";

export const metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: "/" },
  openGraph: {
    title: TITULO,
    description: DESCRICAO,
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: "Let's Touch Base.",
    // Declarada aqui: o openGraph próprio da home substitui a imagem automática de app/opengraph-image.js.
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Let's Touch Base. · CRM para WhatsApp com IA" }],
  },
  twitter: { card: "summary_large_image", title: TITULO, description: DESCRICAO, images: ["/twitter-image"] },
};

// Dados estruturados (SEO, 01/12/2026): só o que já aparece no site (rodapé e Política de Privacidade).
const DADOS_ESTRUTURADOS = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${URL_SITE}/#organizacao`,
      name: "Let's Touch Base",
      legalName: EMPRESA.razaoSocial,
      taxID: EMPRESA.cnpj,
      url: `${URL_SITE}/`,
      email: EMPRESA.email,
      address: {
        "@type": "PostalAddress",
        streetAddress: EMPRESA.enderecoPartes.rua,
        addressLocality: EMPRESA.enderecoPartes.cidade,
        addressRegion: EMPRESA.enderecoPartes.uf,
        postalCode: EMPRESA.enderecoPartes.cep,
        addressCountry: "BR",
      },
    },
    {
      "@type": "WebSite",
      "@id": `${URL_SITE}/#site`,
      name: "Let's Touch Base.",
      url: `${URL_SITE}/`,
      inLanguage: "pt-BR",
      publisher: { "@id": `${URL_SITE}/#organizacao` },
    },
  ],
};

export default function Inicio() {
  return (
    <>
      <script
        type="application/ld+json"
        // Conteúdo fixo do próprio código (sem dado de usuário); "<" escapado por segurança.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(DADOS_ESTRUTURADOS).replace(/</g, "\\u003c") }}
      />
      <LandingHeader />
      <main>
        <CinematicHero />
        <ProblemaNarrativa />
        <PilaresRoda />
        <OperacaoParede />
        <ProximasEtapas />
        <FormularioDiagnostico />
      </main>
      <SobreExpressao />
      <RodapeLanding />
      <WhatsAppFlutuante />
    </>
  );
}
