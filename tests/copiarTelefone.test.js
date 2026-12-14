// Telefone no cabeçalho da ficha com botão de copiar (contato manual pelo WhatsApp do celular).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { telefoneParaCopiar, formatarTelefone } from "../lib/telefone.js";

test("telefone copiado sai com + e DDI, pronto para colar no WhatsApp", () => {
  assert.equal(telefoneParaCopiar("5511977776666"), "+5511977776666");
  assert.equal(telefoneParaCopiar("+55 (11) 97777-6666"), "+5511977776666");
  assert.equal(telefoneParaCopiar("(21) 98888-7777"), "+5521988887777"); // sem DDI ganha o 55
  assert.equal(telefoneParaCopiar("558199887766"), "+558199887766"); // fixo/antigo, 12 dígitos
  assert.equal(telefoneParaCopiar(""), "");
  assert.equal(telefoneParaCopiar(null), "");
  assert.equal(formatarTelefone("5511977776666"), "(11) 97777-6666");
});

test("cabeçalho da ficha mostra o telefone de contato (ou o do bot) com o botão de copiar", () => {
  const ficha = readFileSync(new URL("../components/ClientDetailView.jsx", import.meta.url), "utf8");
  assert.match(ficha, /<CopiarTelefone telefone=\{lead\.whatsapp_contato \|\| lead\.phone_number\} \/>/);
  const botao = readFileSync(new URL("../components/CopiarTelefone.jsx", import.meta.url), "utf8");
  assert.match(botao, /navigator\.clipboard\.writeText/);
  assert.match(botao, /aria-label=\{`Copiar telefone/);
  assert.match(botao, /aria-live="polite"/);
});
