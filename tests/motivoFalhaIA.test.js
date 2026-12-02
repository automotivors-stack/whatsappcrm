// Motivo provável da falha da IA, mostrado no aviso ao consultor e na página /api/diagnostico/ia (02/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { motivoFalhaIA } from "../lib/motivoFalhaIA.js";

const apiErro = (status, tipo, mensagem) => {
  const e = new Error(`${status} ${JSON.stringify({ type: "error", error: { type: tipo, message: mensagem } })}`);
  e.status = status;
  e.error = { type: "error", error: { type: tipo, message: mensagem } };
  return e;
};

test("cada erro da Anthropic vira um motivo em português com o que fazer", () => {
  assert.equal(motivoFalhaIA(apiErro(401, "authentication_error", "invalid x-api-key")).codigo, "chave");
  assert.equal(motivoFalhaIA(apiErro(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.")).codigo, "creditos");
  assert.equal(motivoFalhaIA(apiErro(429, "rate_limit_error", "You have reached your specified workspace API usage limits.")).codigo, "teto");
  assert.equal(motivoFalhaIA(apiErro(429, "rate_limit_error", "Number of request tokens has exceeded your per-minute rate limit")).codigo, "teto");
  assert.equal(motivoFalhaIA(apiErro(404, "not_found_error", "model: claude-x")).codigo, "modelo");
  assert.equal(motivoFalhaIA(apiErro(529, "overloaded_error", "Overloaded")).codigo, "instabilidade");
  assert.equal(motivoFalhaIA(apiErro(500, "api_error", "Internal")).codigo, "instabilidade");
  const pedido = motivoFalhaIA(apiErro(400, "invalid_request_error", "betas: unknown beta server-side-fallback-2026-07-01"));
  assert.equal(pedido.codigo, "pedido");
  assert.match(pedido.texto, /unknown beta/);
  assert.equal(motivoFalhaIA(new Error("Modelo recusou responder (cyber).")).codigo, "recusa");
  assert.equal(motivoFalhaIA(new Error("algo estranho")).codigo, "desconhecido");
});

test("tempo esgotado e falta de conexão do SDK", () => {
  assert.equal(motivoFalhaIA(new Anthropic.APIConnectionTimeoutError()).codigo, "tempo");
  assert.equal(motivoFalhaIA(new Anthropic.APIConnectionError({ message: "fetch failed" })).codigo, "conexao");
});

test("o texto é curto (cabe no aviso do WhatsApp)", () => {
  const longo = motivoFalhaIA(apiErro(400, "invalid_request_error", "x".repeat(5000)));
  assert.ok(longo.texto.length < 300);
});
