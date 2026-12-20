// Segurança da landing pública: percorre TODAS as páginas e rotas de API do app e garante que só as
// exceções explícitas (ROTAS_PUBLICAS) abrem sem usuário e senha. Rota nova sem proteção quebra este teste.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { proxy, rotaPublica, config } from "../proxy.js";

const APP = new URL("../app/", import.meta.url).pathname;

/** app/(crm)/kanban/page.jsx → { caminho: "/kanban", metodos: ["GET"] }; [id] vira 1; grupos (x) somem. */
function mapearRotas(dir = APP) {
  const rotas = [];
  for (const nome of readdirSync(dir)) {
    const cheio = join(dir, nome);
    if (statSync(cheio).isDirectory()) { rotas.push(...mapearRotas(cheio)); continue; }
    if (!/^(page\.jsx|route\.js)$/.test(nome)) continue;
    const partes = relative(APP, dir).split(sep).filter((p) => p && !/^\(.*\)$/.test(p)).map((p) => (/^\[.*\]$/.test(p) ? "1" : p));
    const caminho = `/${partes.join("/")}`;
    const metodos = nome === "page.jsx"
      ? ["GET", "HEAD", "POST"]
      : [...readFileSync(cheio, "utf8").matchAll(/export (?:async )?function (GET|POST|PATCH|PUT|DELETE)/g)].map((m) => m[1]);
    rotas.push({ caminho, metodos, arquivo: relative(APP, cheio) });
  }
  return rotas;
}

const req = (metodo, caminho, auth) => new Request(`http://crm.exemplo${caminho}`, {
  method: metodo, headers: auth ? { authorization: auth } : {},
});
const basic = (u, s) => `Basic ${btoa(`${u}:${s}`)}`;
const publica = (m, c) => rotaPublica(m, c);

before(() => Object.assign(process.env, { CRM_USUARIO: "consultor", CRM_SENHA: "senha-forte" }));

test("o mapa de rotas acha as páginas e APIs do CRM", () => {
  const caminhos = mapearRotas().map((r) => r.caminho);
  for (const c of ["/", "/kanban", "/dashboard", "/api/leads", "/api/leads/1", "/api/aprovacoes/1", "/api/webhooks/whatsapp", "/api/dashboard/metrics"]) {
    assert.ok(caminhos.includes(c), `faltou ${c}`);
  }
});

test("sem senha, só as exceções explícitas abrem; todo o resto responde 401", () => {
  const abertas = [];
  for (const { caminho, metodos, arquivo } of mapearRotas()) {
    for (const metodo of metodos) {
      const r = proxy(req(metodo, caminho));
      if (publica(metodo, caminho)) {
        assert.equal(r, undefined, `${metodo} ${caminho} deveria ser público`);
        abertas.push(`${metodo} ${caminho}`);
      } else {
        assert.equal(r?.status, 401, `${metodo} ${caminho} (${arquivo}) abriu sem senha`);
      }
    }
  }
  assert.deepEqual(abertas.sort(), [
    "GET /", "GET /api/auth/1", "GET /api/cron/conversas-paradas", "GET /api/cron/lembrete-contatos", "GET /api/cron/limpeza", "GET /cadastro", "GET /cliente", "GET /entrar", "GET /esqueci-senha", "GET /privacidade", "GET /redefinir-senha",
    "HEAD /", "HEAD /cadastro", "HEAD /cliente", "HEAD /entrar", "HEAD /esqueci-senha", "HEAD /privacidade", "HEAD /redefinir-senha",
    "POST /api/auth/1", "POST /api/webhooks/site", "POST /api/webhooks/whatsapp",
  ]);
});

test("com a senha certa, as rotas do CRM abrem; com a errada, não", () => {
  assert.equal(proxy(req("GET", "/kanban", basic("consultor", "senha-forte"))), undefined);
  assert.equal(proxy(req("GET", "/api/leads", basic("consultor", "errada"))).status, 401);
});

test("variações do caminho público não furam a regra", () => {
  for (const [m, c] of [
    ["POST", "/"], ["PATCH", "/"], ["GET", "/api/webhooks/whatsapp"], ["POST", "/api/webhooks/whatsappX"],
    ["POST", "/api/webhooks/outro"], ["GET", "/index"], ["GET", "/api"], ["GET", "/api/"],
    // Área do cliente: só as telas e o login abrem; o CRM e suas APIs continuam fechados.
    ["GET", "/api/auth"], ["GET", "/api/authx/1"], ["PATCH", "/api/auth/sign-in/email"], ["POST", "/cliente"],
    ["GET", "/cliente/outra"], ["GET", "/entrar/x"], ["GET", "/api/contas-clientes"], ["POST", "/api/contas-clientes/abc"],
  ]) {
    assert.equal(proxy(req(m, c))?.status, 401, `${m} ${c}`);
  }
});

test("sem CRM_USUARIO/CRM_SENHA: CRM bloqueado (503), landing e webhook continuam abrindo", () => {
  const antes = { ...process.env };
  delete process.env.CRM_USUARIO;
  delete process.env.CRM_SENHA;
  try {
    assert.equal(proxy(req("GET", "/")), undefined);
    assert.equal(proxy(req("POST", "/api/webhooks/whatsapp")), undefined);
    assert.equal(proxy(req("GET", "/dashboard")).status, 503);
  } finally {
    Object.assign(process.env, antes);
  }
});

test("o matcher só deixa de fora os estáticos do build", () => {
  const re = new RegExp(`^${config.matcher[0]}$`);
  for (const c of ["/", "/kanban", "/api/leads", "/api/webhooks/whatsapp", "/qualquer"]) assert.ok(re.test(c), `${c} precisa passar pelo proxy`);
  for (const c of ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico"]) assert.ok(!re.test(c), c);
});

test("política de privacidade: pública só fora do rascunho, e publicada sem marcadores pendentes", async () => {
  const { RASCUNHO, SECOES } = await import("../content/privacidade.js");
  if (RASCUNHO) {
    assert.equal(proxy(req("GET", "/privacidade"))?.status, 401);
  } else {
    assert.equal(proxy(req("GET", "/privacidade")), undefined);
    const texto = JSON.stringify(SECOES);
    assert.doesNotMatch(texto, /\[(preencher|confirmar|revisar)[^\]]*\]/);
    assert.match(texto, /Brooklyn Software House/);
    assert.match(texto, /Rua Marau, 1615, Centro, Imbé\/RS, CEP 95625-000/);
  }
});

test("senha errada 10 vezes do mesmo IP bloqueia por 15 minutos; outro IP e o primeiro acesso sem senha não contam", async () => {
  const { zerarFalhas, MAX_FALHAS } = await import("../proxy.js");
  zerarFalhas();
  const comIp = (ip, auth) => new Request("http://crm.exemplo/kanban", { headers: { "x-real-ip": ip, ...(auth ? { authorization: auth } : {}) } });
  for (let i = 0; i < 20; i += 1) assert.equal(proxy(comIp("1.1.1.1")).status, 401); // sem senha: não conta
  for (let i = 0; i < MAX_FALHAS; i += 1) assert.equal(proxy(comIp("1.1.1.1", basic("consultor", "errada"))).status, 401);
  const r = proxy(comIp("1.1.1.1", basic("consultor", "senha-forte")));
  assert.equal(r.status, 429); // bloqueado mesmo com a senha certa
  assert.equal(r.headers.get("retry-after"), "900");
  assert.equal(proxy(comIp("2.2.2.2", basic("consultor", "senha-forte"))), undefined);
  // rotas públicas continuam abrindo para o IP bloqueado
  assert.equal(proxy(new Request("http://crm.exemplo/", { headers: { "x-real-ip": "1.1.1.1" } })), undefined);
  zerarFalhas();
});
