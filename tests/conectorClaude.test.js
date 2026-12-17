// Conector do Claude (14/12/2026): servidor MCP em /api/mcp, chave própria no proxy, ferramentas com as regras do Kanban.
import { test, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { proxy, zerarFalhas, MIN_CHAVE_JARVIS, MAX_FALHAS } from "../proxy.js";
import { migrar } from "../lib/db.js";
import { FERRAMENTAS, executarFerramenta, ajustarProximoContato, proximaHoraCheia } from "../lib/conectorClaude.js";
import { criarServidor } from "../app/api/mcp/route.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

const CHAVE = "c".repeat(MIN_CHAVE_JARVIS + 8);
let ipSeq = 0;
const req = (metodo, caminho, auth, ip = `10.1.0.${++ipSeq}`) => new Request(`http://crm.exemplo${caminho}`, {
  method: metodo, headers: { "x-real-ip": ip, ...(auth ? { authorization: auth } : {}) },
});
before(() => Object.assign(process.env, { CRM_USUARIO: "consultor", CRM_SENHA: "senha-forte", CONECTOR_CLAUDE_CHAVE: CHAVE, JARVIS_CHAVE_LEITURA: "j".repeat(MIN_CHAVE_JARVIS) }));

let pasta, db;
beforeEach(async () => {
  zerarFalhas();
  pasta = mkdtempSync(join(tmpdir(), "crm-conector-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await migrar(db);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

// Datas no ano que vem: o servidor confere "data futura" pelo relógio real, então datas fixas venceriam.
const ANO = new Date().getFullYear() + 1;
const AGORA = new Date(`${ANO}-12-14T12:40:00Z`); // 09:40 em Brasília
const chamar = async (nome, args) => {
  const r = await executarFerramenta(db, nome, args, AGORA);
  return { erro: r.isError === true, texto: r.content[0].text, dados: r.isError ? null : JSON.parse(r.content[0].text) };
};
const card = (extra = {}) => ({
  empresa: "[EXEMPLO] Loja A", nome_contato: "Ana", telefone: "+55 (11) 99999-0001", proximo_contato_em: `${ANO}-12-15T10:00`, ...extra,
});

test("proxy: a chave do conector abre só /api/mcp; outras rotas 403; chave errada conta no bloqueio", () => {
  for (const m of ["POST", "GET", "DELETE"]) assert.equal(proxy(req(m, "/api/mcp", `Bearer ${CHAVE}`)), undefined, m);
  for (const [m, c] of [["GET", "/api/leads"], ["POST", "/api/leads"], ["GET", "/kanban"], ["POST", "/api/whatsapp/send"], ["PUT", "/api/mcp"]]) {
    assert.equal(proxy(req(m, c, `Bearer ${CHAVE}`))?.status, 403, `${m} ${c}`);
  }
  assert.equal(proxy(req("POST", "/api/mcp"))?.status, 401);
  const ip = "10.9.8.7";
  for (let i = 0; i < MAX_FALHAS; i += 1) proxy(req("POST", "/api/mcp", "Bearer errada", ip));
  assert.equal(proxy(req("POST", "/api/mcp", `Bearer ${CHAVE}`, ip)).status, 429);
  // A chave do Jarvis continua só leitura e não abre o conector.
  assert.equal(proxy(req("POST", "/api/mcp", `Bearer ${"j".repeat(MIN_CHAVE_JARVIS)}`))?.status, 403);
});

test("proxy: sem a variável ou com chave curta, o conector fica fechado", () => {
  const antes = process.env.CONECTOR_CLAUDE_CHAVE;
  try {
    delete process.env.CONECTOR_CLAUDE_CHAVE;
    assert.equal(proxy(req("POST", "/api/mcp", `Bearer ${CHAVE}`)).status, 401);
    process.env.CONECTOR_CLAUDE_CHAVE = "curta";
    assert.equal(proxy(req("POST", "/api/mcp", "Bearer curta")).status, 401);
  } finally {
    process.env.CONECTOR_CLAUDE_CHAVE = antes;
  }
});

test("próximo contato: data passada vira a próxima hora cheia de hoje (Brasília)", () => {
  assert.equal(proximaHoraCheia(AGORA), `${ANO}-12-14T10:00`);
  assert.deepEqual(ajustarProximoContato(`${ANO}-12-14T08:00`, AGORA), { valor: `${ANO}-12-14T10:00`, ajustado: true });
  assert.deepEqual(ajustarProximoContato(`${ANO}-12-14T16:00`, AGORA), { valor: `${ANO}-12-14T16:00`, ajustado: false });
});

test("ferramentas: toda ferramenta tem descrição e as de escrita não incluem apagar, perder ou enviar", () => {
  const nomes = FERRAMENTAS.map((f) => f.nome);
  assert.ok(nomes.includes("importar_cards") && nomes.includes("ver_card"));
  for (const f of FERRAMENTAS) assert.ok(f.descricao.length > 20, f.nome);
  assert.ok(!nomes.some((n) => /apagar|perd|enviar|whatsapp|email|aprovar/.test(n)));
});

test("importar_cards: cria, move de fase com fornecedor, ajusta hora passada, separa 409 e erros", async () => {
  const r = await chamar("importar_cards", {
    cards: [
      card({ fase: "Operando", fornecedor: "Pushin Pay", proximo_contato_em: `${ANO}-12-14T08:00` }),
      card({ empresa: "[EXEMPLO] Loja B", telefone: "+55 (21) 98888-0002", fase: "Avançado", email: "b@exemplo.com" }),
      card({ empresa: "[EXEMPLO] Repetida" }), // mesmo telefone da Loja A
      card({ empresa: "[EXEMPLO] Sem telefone", telefone: "123" }),
      card({ empresa: "[EXEMPLO] Operando sem fornecedor", telefone: "+55 (31) 97777-0003", fase: "Operando" }),
    ],
  });
  assert.equal(r.erro, false, r.texto);
  assert.equal(r.dados.criados, 3);
  assert.equal(r.dados.ja_existentes, 1);
  assert.equal(r.dados.com_erro, 1);
  assert.match(r.dados.lista_criados[0].aviso, new RegExp(`ajustado para ${ANO}-12-14 10:00`));
  const { rows } = await db.execute("SELECT nome_ou_razao_social, status_kanban, fornecedor_operacao FROM oportunidades ORDER BY id");
  assert.deepEqual(rows.map((x) => [x.status_kanban, x.fornecedor_operacao]), [["Operando", "Pushin Pay"], ["Avançado", null], ["Contato Recebido", null]]);
  assert.match(r.dados.lista_criados[2].aviso ?? "", /não foi para "Operando"/);
  // Ninguém recebe mensagem: o contato nasce pausado e nada vai para interações.
  assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM interacoes_cliente")).rows[0].n), 0);
  assert.equal(Number((await db.execute("SELECT COUNT(*) n FROM contatos WHERE status_relacionamento <> 'pausado_humano'")).rows[0].n), 0);
});

test("ler, mover, editar, registrar contato e agenda", async () => {
  const { dados: { id } } = await chamar("criar_card", card());
  const lista = await chamar("listar_cards", { busca: "Loja A" });
  assert.equal(lista.dados.total, 1);
  assert.equal(lista.dados.cards[0].proximo_contato, `${ANO}-12-15T10:00`);

  assert.equal((await chamar("mover_card", { id, fase: "Interessado" })).dados.fase, "Interessado");
  const semFornecedor = await chamar("mover_card", { id, fase: "Operando" });
  assert.equal(semFornecedor.erro, true);
  assert.match(semFornecedor.texto, /fornecedor/i);

  assert.equal((await chamar("editar_card", { id, campos: { volume_mensal: "R$ 80 mil" } })).erro, false);
  assert.equal((await chamar("editar_card", { id, campos: { status_kanban: "Operando" } })).erro, true);

  const reg = await chamar("registrar_contato", { id, canal: "ligacao", anotacao: "Pediu proposta", proximo_contato_em: `${ANO + 1}-01-10T09:00` });
  assert.equal(reg.erro, false, reg.texto);

  const dossie = await chamar("ver_card", { id });
  assert.equal(dossie.dados.card.volume_mensal, "R$ 80 mil");
  assert.equal(dossie.dados.contatos_registrados.length, 1);

  assert.equal((await chamar("ver_card", { id: 999 })).erro, true);
  const agenda = await chamar("agenda_de_contatos", { dias: 0 });
  assert.equal(agenda.dados.length, 0); // próximo contato só em janeiro do ano seguinte
});

test("MCP de ponta a ponta: initialize, tools/list com anotações e tools/call", async () => {
  const rpc = async (corpo) => {
    const servidor = criarServidor(db);
    const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await servidor.connect(t);
    const resp = await t.handleRequest(new Request("http://crm.exemplo/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify(corpo),
    }));
    await servidor.close();
    return resp.json();
  };
  const ini = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "teste", version: "1" } } });
  assert.equal(ini.result.serverInfo.name, "crm-lets-touch-base");
  const lista = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  const ver = lista.result.tools.find((t) => t.name === "ver_card");
  assert.equal(ver.annotations.readOnlyHint, true);
  assert.equal(lista.result.tools.find((t) => t.name === "importar_cards").annotations.readOnlyHint, false);
  for (const t of lista.result.tools) assert.equal(typeof t.annotations.destructiveHint, "boolean", t.name);
  const chamada = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "listar_cards", arguments: {} } });
  assert.deepEqual(JSON.parse(chamada.result.content[0].text), { total: 0, cards: [] });
});
