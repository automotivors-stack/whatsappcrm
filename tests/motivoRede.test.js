// Motivo do erro de rede CRM → OpenWA (página /api/diagnostico/openwa), 07/12/2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { motivoRede } from "../lib/motivoRede.js";

const falha = (code) => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("x"), { code }) });

test("traduz as causas comuns do fetch failed", () => {
  assert.equal(motivoRede(falha("ECONNREFUSED")).codigo, "ECONNREFUSED");
  assert.match(motivoRede(falha("ECONNREFUSED")).texto, /recusou/);
  assert.match(motivoRede(falha("UND_ERR_CONNECT_TIMEOUT")).texto, /não respondeu a tempo/);
  assert.match(motivoRede(falha("ENOTFOUND")).texto, /DNS/);
  assert.match(motivoRede(Object.assign(new Error("t"), { name: "TimeoutError" })).texto, /a tempo/);
  assert.match(motivoRede(falha("XYZ")).texto, /erro de rede/);
});
