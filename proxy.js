// Política de acesso: TUDO exige usuário e senha do consultor (HTTP Basic), exceto a lista
// explícita ROTAS_PUBLICAS abaixo. Rota nova nasce protegida. O Kanban, o dashboard e as APIs expõem
// CPF/CNPJ e dados comerciais. Sem CRM_USUARIO/CRM_SENHA configurados, o CRM fica bloqueado
// (falha fechada); as rotas públicas continuam abrindo.
// tests/acessoPublico.test.js percorre todas as rotas do app e falha se alguma fora da lista abrir sem senha.

import { RASCUNHO } from "./content/privacidade.js";

/**
 * Únicas exceções, por caminho EXATO (ou prefixo, quando indicado) e método:
 *  - "/" (GET/HEAD): landing institucional; não lê banco nem dados do CRM.
 *  - "/api/webhooks/whatsapp" (POST): eventos do OpenWA, protegidos pela assinatura HMAC (webhookOpenwa.js).
 *  - "/api/webhooks/site" (POST): leads do formulário do site (20/12/2026), protegidos pela chave SITE_LEADS_CHAVE
 *    (a rota confere, services/leadSite.js; sem a chave configurada, 503).
 *  - "/entrar", "/cadastro", "/esqueci-senha", "/redefinir-senha" (GET/HEAD): telas de login, cadastro e troca de
 *    senha da área do cliente; não leem dados do CRM (a troca é autorizada pelo token do Better Auth).
 *  - "/cliente" (GET/HEAD): área do cliente; só mostra algo com a sessão do cliente (lib/auth.js), e só o card
 *    vinculado a ele pelo consultor (services/contasClientes.js). Sem sessão, manda para /entrar.
 *  - prefixo "/api/auth/" (GET/POST): rotas do Better Auth (cadastro, entrada, Google, sessão, saída).
 *  - "/privacidade" (GET/HEAD): Política de Privacidade, texto fixo (content/privacidade.js); enquanto RASCUNHO = true,
 *    exige a senha do painel.
 *  - "/robots.txt" e "/sitemap.xml" (GET/HEAD): arquivos para buscadores (app/robots.js, app/sitemap.js); só listam
 *    endereços públicos. "/icon", "/apple-icon", "/opengraph-image" e "/twitter-image" (GET/HEAD): imagens geradas
 *    só com o nome da marca (lib/imagensMarca.js), sem dados.
 *  - "/api/cron/limpeza", "/api/cron/lembrete-contatos" e "/api/cron/conversas-paradas" (GET): rotinas do Cron da Vercel, protegidas pelo
 *    CRON_SECRET (a rota confere, lib/cron.js).
 * Conta de cliente nunca abre o CRM: o restante continua exigindo a senha do consultor.
 */
export const ROTAS_PUBLICAS = [
  { caminho: "/", metodos: ["GET", "HEAD"] },
  { caminho: "/api/webhooks/whatsapp", metodos: ["POST"] },
  { caminho: "/api/webhooks/site", metodos: ["POST"] },
  { caminho: "/entrar", metodos: ["GET", "HEAD"] },
  { caminho: "/cadastro", metodos: ["GET", "HEAD"] },
  { caminho: "/cliente", metodos: ["GET", "HEAD"] },
  { caminho: "/esqueci-senha", metodos: ["GET", "HEAD"] },
  { caminho: "/redefinir-senha", metodos: ["GET", "HEAD"] },
  { prefixo: "/api/auth/", metodos: ["GET", "POST"] },
  ...(RASCUNHO ? [] : [{ caminho: "/privacidade", metodos: ["GET", "HEAD"] }]),
  { caminho: "/robots.txt", metodos: ["GET", "HEAD"] },
  { caminho: "/sitemap.xml", metodos: ["GET", "HEAD"] },
  { caminho: "/icon", metodos: ["GET", "HEAD"] },
  { caminho: "/apple-icon", metodos: ["GET", "HEAD"] },
  { caminho: "/opengraph-image", metodos: ["GET", "HEAD"] },
  { caminho: "/twitter-image", metodos: ["GET", "HEAD"] },
  { caminho: "/api/cron/limpeza", metodos: ["GET"] },
  { caminho: "/api/cron/lembrete-contatos", metodos: ["GET"] },
  { caminho: "/api/cron/conversas-paradas", metodos: ["GET"] },
];

/**
 * Chave só de leitura do Jarvis (assistente pessoal do consultor no Open WebUI), 06/12/2026.
 * Vem em "Authorization: Bearer <JARVIS_CHAVE_LEITURA>" e abre SÓ estas rotas, SÓ com GET: lista de leads,
 * dossiê de um lead e métricas do dashboard. Nenhuma escrita (mudar fase, aprovar, disparar mensagem, apagar):
 * com a chave certa em outra rota ou método, 403. Chave errada conta como senha errada (bloqueio por IP).
 * Sem a variável, ou com menos de MIN_CHAVE_JARVIS caracteres, a chave não abre nada (falha fechada).
 */
export const ROTAS_JARVIS = [/^\/api\/leads$/, /^\/api\/leads\/\d+$/, /^\/api\/dashboard\/metrics$/];
export const MIN_CHAVE_JARVIS = 32;

/**
 * Conector do Claude (14/12/2026, lib/conectorClaude.js): "Authorization: Bearer <CONECTOR_CLAUDE_CHAVE>" abre SÓ a rota
 * do servidor MCP (/api/mcp). Lá as ferramentas leem e editam cards pelas mesmas funções do Kanban (sem apagar, sem
 * marcar perdido, sem enviar mensagens). Com a chave em outra rota, 403. Chave errada conta como senha errada.
 * Sem a variável, ou com menos de MIN_CHAVE_JARVIS caracteres, a chave não abre nada (falha fechada).
 */
export const CAMINHO_CONECTOR = "/api/mcp";
export const METODOS_CONECTOR = ["POST", "GET", "DELETE"];

export function rotaConector(metodo, caminho) {
  return caminho === CAMINHO_CONECTOR && METODOS_CONECTOR.includes(metodo);
}

export function leituraJarvis(metodo, caminho) {
  return metodo === "GET" && ROTAS_JARVIS.some((r) => r.test(caminho));
}

export function rotaPublica(metodo, caminho) {
  return ROTAS_PUBLICAS.some(
    (r) => r.metodos.includes(metodo) && (r.prefixo ? caminho.startsWith(r.prefixo) && caminho.length > r.prefixo.length : r.caminho === caminho),
  );
}

function iguais(a, b) {
  // Comparação em tempo constante para o tamanho dado.
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i += 1) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

// Bloqueio de tentativas (revisão de segurança, 29/11/2026): depois de MAX_FALHAS senhas erradas do mesmo endereço IP
// em JANELA_MS, esse IP fica bloqueado (429) até a janela passar. Fica na memória do servidor: cada instância da Vercel
// conta à parte, então é uma barreira contra robôs, não uma garantia. A defesa principal é a senha longa.
export const MAX_FALHAS = 10;
export const JANELA_MS = 15 * 60_000;
const falhas = new Map(); // ip → { n, desde }

function ipDe(request) {
  const h = request.headers;
  return (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "desconhecido").trim();
}

function bloqueado(ip, agora) {
  const f = falhas.get(ip);
  if (!f) return false;
  if (agora - f.desde > JANELA_MS) {
    falhas.delete(ip);
    return false;
  }
  return f.n >= MAX_FALHAS;
}

function registrarFalha(ip, agora) {
  const f = falhas.get(ip);
  if (!f || agora - f.desde > JANELA_MS) falhas.set(ip, { n: 1, desde: agora });
  else f.n += 1;
  if (falhas.size > 10_000) falhas.clear(); // nunca cresce sem limite
}

/** Só para os testes. */
export function zerarFalhas() {
  falhas.clear();
}

function recusar(request, status, mensagem, cabecalhos = {}) {
  // Rotas de API respondem no padrão { error }; páginas, em texto.
  const ehApi = new URL(request.url).pathname.startsWith("/api/");
  return ehApi
    ? Response.json({ error: mensagem }, { status, headers: cabecalhos })
    : new Response(mensagem, { status, headers: cabecalhos });
}

export function proxy(request) {
  if (rotaPublica(request.method, new URL(request.url).pathname)) return undefined;

  const usuario = process.env.CRM_USUARIO;
  const senha = process.env.CRM_SENHA;
  if (!usuario || !senha) {
    return recusar(request, 503, "Acesso não configurado: defina CRM_USUARIO e CRM_SENHA.");
  }

  const ip = ipDe(request);
  const agora = Date.now();
  if (bloqueado(ip, agora)) {
    return recusar(request, 429, "Muitas tentativas de senha. Espere 15 minutos e tente de novo.", { "Retry-After": "900" });
  }

  const cabecalho = request.headers.get("authorization") ?? "";
  if (cabecalho.startsWith("Bearer ")) {
    const chave = process.env.JARVIS_CHAVE_LEITURA ?? "";
    const enviada = cabecalho.slice(7).trim();
    if (chave.length >= MIN_CHAVE_JARVIS && iguais(enviada, chave)) {
      if (leituraJarvis(request.method, new URL(request.url).pathname)) return undefined;
      return recusar(request, 403, "A chave do Jarvis só lê leads e métricas.");
    }
    const chaveConector = process.env.CONECTOR_CLAUDE_CHAVE ?? "";
    if (chaveConector.length >= MIN_CHAVE_JARVIS && iguais(enviada, chaveConector)) {
      if (rotaConector(request.method, new URL(request.url).pathname)) return undefined;
      return recusar(request, 403, "A chave do conector do Claude só abre /api/mcp.");
    }
    registrarFalha(ip, agora);
    return recusar(request, 401, "Acesso restrito.");
  }
  if (cabecalho.startsWith("Basic ")) {
    let decodificado = "";
    try {
      // UTF-8, para senhas com acento ou "ç" funcionarem.
      const bytes = Uint8Array.from(atob(cabecalho.slice(6).trim()), (c) => c.charCodeAt(0));
      decodificado = new TextDecoder().decode(bytes);
    } catch {
      decodificado = "";
    }
    const separador = decodificado.indexOf(":");
    if (separador > 0) {
      const u = decodificado.slice(0, separador);
      const s = decodificado.slice(separador + 1);
      if (iguais(u, usuario) && iguais(s, senha)) return undefined; // segue para a rota
    }
    // Só conta senha errada de verdade (o primeiro acesso, sem senha, é o navegador pedindo o login).
    registrarFalha(ip, agora);
  }
  return recusar(request, 401, "Acesso restrito.", { "WWW-Authenticate": 'Basic realm="CRM", charset="UTF-8"' });
}

export const config = {
  // Passa por aqui TODA requisição, menos os arquivos estáticos gerados no build do Next
  // (JS, CSS, fontes) e o favicon. As exceções públicas ficam em ROTAS_PUBLICAS, não no matcher.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
