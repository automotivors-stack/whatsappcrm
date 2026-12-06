// Chave só de leitura do Jarvis (proxy.js, 06/12/2026): abre GET de leads, dossiê e métricas; nada mais.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { proxy, zerarFalhas, MAX_FALHAS, MIN_CHAVE_JARVIS } from "../proxy.js";

const CHAVE = "j".repeat(MIN_CHAVE_JARVIS);
let ipSeq = 0;
const req = (metodo, caminho, auth, ip = `10.0.0.${++ipSeq}`) => new Request(`http://crm.exemplo${caminho}`, {
  method: metodo, headers: { "x-real-ip": ip, ...(auth ? { authorization: auth } : {}) },
});
const bearer = (c) => `Bearer ${c}`;

before(() => Object.assign(process.env, { CRM_USUARIO: "consultor", CRM_SENHA: "senha-forte", JARVIS_CHAVE_LEITURA: CHAVE }));
beforeEach(() => zerarFalhas());

test("com a chave, abre só a leitura de leads, dossiê e métricas", () => {
  for (const c of ["/api/leads", "/api/leads?perdidos=1", "/api/leads/7", "/api/dashboard/metrics?periodo=mes"]) {
    assert.equal(proxy(req("GET", c, bearer(CHAVE))), undefined, c);
  }
});

test("com a chave, escrita e outras rotas respondem 403", () => {
  for (const [m, c] of [
    ["PATCH", "/api/leads/7"], ["PATCH", "/api/leads"], ["POST", "/api/leads"], ["POST", "/api/aprovacoes/1"],
    ["POST", "/api/whatsapp/send"], ["POST", "/api/email/send"], ["POST", "/api/leads/7/apagar"], ["POST", "/api/leads/7/perda"],
    ["GET", "/api/leads/7/contatos"], ["GET", "/api/aprovacoes"], ["GET", "/api/contas-clientes"], ["GET", "/kanban"],
    ["GET", "/dashboard"], ["GET", "/api/leads/abc"], ["HEAD", "/api/leads"],
  ]) {
    assert.equal(proxy(req(m, c, bearer(CHAVE)))?.status, 403, `${m} ${c}`);
  }
});

test("chave errada: 401 e conta como tentativa errada do IP", () => {
  const ip = "10.9.9.9";
  assert.equal(proxy(req("GET", "/api/leads", bearer("x".repeat(MIN_CHAVE_JARVIS)), ip)).status, 401);
  for (let i = 1; i < MAX_FALHAS; i += 1) proxy(req("GET", "/api/leads", bearer("errada"), ip));
  assert.equal(proxy(req("GET", "/api/leads", bearer(CHAVE), ip)).status, 429);
});

test("sem a variável ou com chave curta, a chave não abre nada", () => {
  const antes = process.env.JARVIS_CHAVE_LEITURA;
  try {
    delete process.env.JARVIS_CHAVE_LEITURA;
    assert.equal(proxy(req("GET", "/api/leads", bearer(""))).status, 401);
    assert.equal(proxy(req("GET", "/api/leads", bearer(CHAVE))).status, 401);
    process.env.JARVIS_CHAVE_LEITURA = "curta";
    assert.equal(proxy(req("GET", "/api/leads", bearer("curta"))).status, 401);
  } finally {
    process.env.JARVIS_CHAVE_LEITURA = antes;
  }
});

test("a senha do consultor continua valendo como antes", () => {
  const basic = `Basic ${btoa("consultor:senha-forte")}`;
  assert.equal(proxy(req("PATCH", "/api/leads/7", basic)), undefined);
  assert.equal(proxy(req("GET", "/kanban", basic)), undefined);
});
