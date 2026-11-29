// "Esqueci a senha" (Better Auth + e-mail) e e-mail de acesso liberado. Sem envio real: o e-mail é capturado.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pasta = mkdtempSync(join(tmpdir(), "crm-senha-"));
const BASE = "http://localhost:3000";
Object.assign(process.env, {
  TURSO_DATABASE_URL: `file:${join(pasta, "s.db")}`,
  BETTER_AUTH_SECRET: "segredo-de-teste-com-mais-de-32-caracteres-123",
  BETTER_AUTH_URL: BASE,
  RESEND_API_KEY: "re_teste",
  RESEND_FROM_EMAIL: "Teste <teste@exemplo.com>",
});

const { getDb, migrar } = await import("../lib/db.js");
const { betterAuth } = await import("better-auth");
const { opcoesAuth } = await import("../lib/auth.js");
const { emailConfigurado, emailRedefinirSenha, emailAcessoLiberado } = await import("../lib/emailsCliente.js");
const { decidirConta } = await import("../services/contasClientes.js");

const db = getDb();
const links = [];
const auth = betterAuth(opcoesAuth({ enviarLinkSenha: async ({ user, url }) => { links.push({ email: user.email, url }); } }));
before(async () => { await migrar(db); });
after(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

const post = (caminho, corpo) => auth.handler(new Request(`${BASE}/api/auth${caminho}`, {
  method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify(corpo),
}));

test("emailConfigurado exige chave e remetente", () => {
  assert.equal(emailConfigurado({}), false);
  assert.equal(emailConfigurado({ RESEND_API_KEY: "x" }), false);
  assert.equal(emailConfigurado({ RESEND_API_KEY: "x", RESEND_FROM_EMAIL: "y" }), true);
});

test("modelos de e-mail: primeiro nome, link e escape de HTML", () => {
  const r = emailRedefinirSenha({ nome: "Ana <b>Souza</b>", url: "https://x/reset?a=1&b=2" });
  assert.match(r.html, /Olá, Ana &lt;b&gt;Souza&lt;\/b&gt;!|Olá, Ana!/);
  assert.ok(!r.html.includes("<b>Souza"));
  assert.match(r.html, /href="https:\/\/x\/reset\?a=1&amp;b=2"/);
  assert.match(r.texto, /https:\/\/x\/reset\?a=1&b=2/);
  assert.match(emailAcessoLiberado({ nome: "Bruno", url: "https://x/entrar" }).assunto, /acesso foi liberado/);
});

test("esqueci a senha: link por e-mail, nova senha vale e a antiga não", async () => {
  const cad = await post("/sign-up/email", { name: "Ana Souza", email: "ana@exemplo.com", password: "senha-antiga-1", telefone: "11988887777", empresa: "Loja" });
  assert.equal(cad.status, 200);

  // E-mail sem conta: mesma resposta (não revela quem é cliente) e nenhum e-mail.
  const semConta = await post("/request-password-reset", { email: "ninguem@exemplo.com", redirectTo: "/redefinir-senha" });
  assert.equal(semConta.status, 200);
  assert.equal(links.length, 0);

  const pedido = await post("/request-password-reset", { email: "ana@exemplo.com", redirectTo: "/redefinir-senha" });
  assert.equal(pedido.status, 200);
  assert.equal(links.length, 1);
  const token = new URL(links[0].url).pathname.split("/").at(-1);
  assert.match(links[0].url, /\/api\/auth\/reset-password\//);

  const curta = await post("/reset-password", { newPassword: "123", token });
  assert.equal(curta.status, 400);
  const troca = await post("/reset-password", { newPassword: "senha-nova-123", token });
  assert.equal(troca.status, 200);
  assert.equal((await post("/reset-password", { newPassword: "outra-senha-123", token })).status, 400); // token de uso único

  assert.equal((await post("/sign-in/email", { email: "ana@exemplo.com", password: "senha-antiga-1" })).status, 401);
  assert.equal((await post("/sign-in/email", { email: "ana@exemplo.com", password: "senha-nova-123" })).status, 200);
});

test("acesso liberado: avisa só na passagem para liberado; falha no e-mail não impede a liberação", async () => {
  const id = (await db.execute("SELECT id FROM cliente_usuarios WHERE email = 'ana@exemplo.com'")).rows[0].id;
  const avisos = [];
  await decidirConta(db, id, { decisao: "liberar" }, { avisar: async (c) => avisos.push(c.email) });
  await decidirConta(db, id, { decisao: "liberar" }, { avisar: async (c) => avisos.push(c.email) }); // "Salvar e liberar" de novo
  assert.deepEqual(avisos, ["ana@exemplo.com"]);

  await decidirConta(db, id, { decisao: "recusar" });
  const c = await decidirConta(db, id, { decisao: "liberar" }, { avisar: async () => { throw new Error("Resend fora"); } });
  assert.equal(c.status_acesso, "liberado");
});
