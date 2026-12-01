// SEO técnico (01/12/2026): robots.txt, sitemap.xml, endereço oficial e "não indexar" no *.vercel.app.
import { test } from "node:test";
import assert from "node:assert/strict";
import robots from "../app/robots.js";
import sitemap from "../app/sitemap.js";
import { URL_SITE } from "../content/site.js";
import { proxy } from "../proxy.js";
import config from "../next.config.mjs";

test("endereço oficial é o domínio com www, sem barra no fim", () => {
  assert.equal(URL_SITE, "https://www.letstouchbase.com.br");
});

test("robots.txt libera o site, bloqueia painel e API e aponta o sitemap", () => {
  const r = robots();
  assert.equal(r.rules[0].allow, "/");
  assert.deepEqual(r.rules[0].disallow, ["/api/", "/kanban", "/dashboard"]);
  assert.equal(r.sitemap, "https://www.letstouchbase.com.br/sitemap.xml");
});

test("sitemap só tem páginas públicas e indexáveis, com o endereço oficial", () => {
  const urls = sitemap().map((p) => p.url);
  assert.deepEqual(urls, ["https://www.letstouchbase.com.br/", "https://www.letstouchbase.com.br/privacidade"]);
  for (const privada of ["/kanban", "/dashboard", "/entrar", "/cliente"]) assert.ok(!urls.some((u) => u.endsWith(privada)));
});

test("robots.txt e sitemap.xml abrem sem a senha do painel; o painel continua fechado", () => {
  Object.assign(process.env, { CRM_USUARIO: "consultor", CRM_SENHA: "senha-forte" });
  const req = (c) => new Request(`http://x${c}`);
  assert.equal(proxy(req("/robots.txt")), undefined);
  assert.equal(proxy(req("/sitemap.xml")), undefined);
  assert.equal(proxy(req("/kanban"))?.status, 401);
});

test("*.vercel.app (produção e prévias) pede para não ser indexado", async () => {
  const regras = await config.headers();
  const vercel = regras.find((r) => r.has?.[0]?.type === "host");
  assert.ok(new RegExp(`^${vercel.has[0].value}$`).test("whatsappcrm-xi-eight.vercel.app"));
  assert.ok(!new RegExp(`^${vercel.has[0].value}$`).test("www.letstouchbase.com.br"));
  assert.deepEqual(vercel.headers, [{ key: "X-Robots-Tag", value: "noindex" }]);
});

test("ícones e imagem de compartilhamento abrem sem senha (só o nome da marca, sem dados)", () => {
  Object.assign(process.env, { CRM_USUARIO: "consultor", CRM_SENHA: "senha-forte" });
  for (const c of ["/icon", "/apple-icon", "/opengraph-image", "/twitter-image"]) assert.equal(proxy(new Request(`http://x${c}`)), undefined, c);
  assert.equal(proxy(new Request("http://x/icon", { method: "POST" }))?.status, 401);
});
