// Limpeza automática de 60 dias (services/limpeza.js): apaga só o aprovado pelo consultor; cards ativos ficam.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { diasLimpeza, limparDadosAntigos } from "../services/limpeza.js";
import { autorizado } from "../lib/cron.js";

let pasta, db;
const VELHO = "datetime('now', '-70 days')";
const RECENTE = "datetime('now', '-10 days')";
const n = async (tabela, where = "1=1") => Number((await db.execute(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${where}`)).rows[0].n);

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-limpeza-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await db.execute("PRAGMA foreign_keys = ON");
  await migrar(db);
  const sql = [
    // Contatos: 01 card ativo antigo, 02 perdido há 70 dias, 03 perdido há 10 dias, 04 sem card antigo,
    // 05 sem card mas falou há 10 dias, 06 sem card com pendência aguardando, 07 recusado há 70 dias, 08 recusado há 10 dias.
    `INSERT INTO contatos (phone_number, updated_at) VALUES ('5500900000001', ${VELHO}), ('5500900000002', ${VELHO}),
       ('5500900000003', ${VELHO}), ('5500900000004', ${VELHO}), ('5500900000005', ${VELHO}), ('5500900000006', ${VELHO}),
       ('5500900000007', ${VELHO}), ('5500900000008', ${VELHO})`,
    `INSERT INTO mensagens_historico (phone_number, role, content, created_at) VALUES
       ('5500900000001', 'user', 'oi', ${VELHO}), ('5500900000002', 'user', 'oi', ${VELHO}), ('5500900000004', 'user', 'oi', ${VELHO}),
       ('5500900000005', 'user', 'oi', ${VELHO}), ('5500900000005', 'user', 'de novo', ${RECENTE}), ('5500900000007', 'user', 'oi', ${VELHO})`,
    `INSERT INTO oportunidades (id, phone_number, nome_ou_razao_social, created_at) VALUES (1, '5500900000001', '[EXEMPLO] Ativo', ${VELHO})`,
    `INSERT INTO oportunidades (id, phone_number, nome_ou_razao_social, perdido_em) VALUES (2, '5500900000002', '[EXEMPLO] Perdido velho', ${VELHO})`,
    `INSERT INTO oportunidades (id, phone_number, nome_ou_razao_social, perdido_em) VALUES (3, '5500900000003', '[EXEMPLO] Perdido novo', ${RECENTE})`,
    `INSERT INTO interacoes_cliente (oportunidade_id, tipo, mensagem) VALUES (1, 'whatsapp_enviado', 'a'), (2, 'whatsapp_enviado', 'b')`,
    `INSERT INTO compromissos (oportunidade_id, titulo, inicio) VALUES (1, 'Reunião', '2026-01-01 10:00:00'), (2, 'Reunião', '2026-01-01 10:00:00')`,
    `INSERT INTO aprovacoes_pendentes (phone_number, dados, status, oportunidade_id, decidido_em) VALUES
       ('5500900000002', '{}', 'aprovado', 2, ${VELHO}), ('5500900000001', '{}', 'aprovado', 1, ${VELHO})`,
    `INSERT INTO aprovacoes_pendentes (phone_number, dados, status) VALUES ('5500900000006', '{}', 'aguardando')`,
    `INSERT INTO aprovacoes_pendentes (phone_number, dados, status, decidido_em) VALUES
       ('5500900000007', '{}', 'descartado', ${VELHO}), ('5500900000008', '{}', 'descartado', ${RECENTE})`,
    `INSERT INTO cliente_usuarios (id, name, email, "emailVerified", "createdAt", "updatedAt", status_acesso, oportunidade_id, decidido_em) VALUES
       ('u1', 'A', 'a@x.example', 0, ${VELHO}, ${VELHO}, 'recusado', NULL, ${VELHO}),
       ('u2', 'B', 'b@x.example', 0, ${VELHO}, ${VELHO}, 'recusado', NULL, ${RECENTE}),
       ('u3', 'C', 'c@x.example', 0, ${VELHO}, ${VELHO}, 'liberado', 2, ${VELHO}),
       ('u4', 'D', 'd@x.example', 0, ${VELHO}, ${VELHO}, 'pendente', NULL, NULL)`,
    `INSERT INTO cliente_sessoes (id, "expiresAt", token, "createdAt", "updatedAt", "userId") VALUES ('s1', ${VELHO}, 't1', ${VELHO}, ${VELHO}, 'u1')`,
    `INSERT INTO cliente_contas (id, "accountId", "providerId", "userId", "createdAt", "updatedAt") VALUES ('c1', 'u1', 'credential', 'u1', ${VELHO}, ${VELHO})`,
    `INSERT INTO eventos_processados (message_id, provider, created_at) VALUES ('velho', 'openwa', ${VELHO}), ('novo', 'openwa', ${RECENTE})`,
  ];
  for (const s of sql) await db.execute(s);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("simulação conta e não apaga nada", async () => {
  const r = await limparDadosAntigos(db, { simular: true });
  assert.equal(r.simulado, true);
  assert.equal(r.itens.cards_perdidos, 1);
  assert.equal(await n("oportunidades"), 3);
  assert.equal(await n("contatos"), 8);
});

test("apaga perdidos antigos, recusados antigos e conversas sem card antigas; mantém o resto", async () => {
  // Resumo da análise de conversa (08/12/2026) de um contato sem card antigo e de um recente.
  await db.execute("INSERT INTO conversas_analise (phone_number, status, resumo) VALUES ('5500900000004', 'resumo', 'x'), ('5500900000005', 'resumo', 'y')");
  const r = await limparDadosAntigos(db);
  assert.deepEqual(r.itens, {
    agenda_de_perdidos: 1, interacoes_de_perdidos: 1, historico_de_perdidos: 0, contas_desvinculadas: 1, diagnosticos_de_perdidos: 1, cards_perdidos: 1,
    diagnosticos_recusados: 1, sessoes_recusadas: 1, logins_recusados: 1, contas_recusadas: 1,
    // 02 (o card perdido saiu nesta mesma limpeza), 04 e 07 (diagnóstico recusado saiu antes)
    analises_sem_card: 1, mensagens_sem_card: 3, contatos_sem_card: 3, eventos_webhook: 1,
  });
  assert.equal(await n("conversas_analise"), 1);
  assert.deepEqual((await db.execute("SELECT id FROM oportunidades ORDER BY id")).rows.map((x) => Number(x.id)), [1, 3]);
  assert.deepEqual((await db.execute("SELECT phone_number FROM contatos ORDER BY 1")).rows.map((x) => x.phone_number.slice(-1)),
    ["1", "3", "5", "6", "8"]);
  assert.equal(await n("interacoes_cliente"), 1);
  assert.equal(await n("compromissos"), 1);
  assert.equal(await n("mensagens_historico", "phone_number = '5500900000005'"), 2); // conversa recente fica inteira
  assert.deepEqual((await db.execute("SELECT id FROM cliente_usuarios ORDER BY id")).rows.map((x) => x.id), ["u2", "u3", "u4"]);
  assert.equal((await db.execute("SELECT oportunidade_id FROM cliente_usuarios WHERE id = 'u3'")).rows[0].oportunidade_id, null);
  assert.equal(await n("aprovacoes_pendentes"), 3); // card ativo, aguardando e recusado recente
  assert.equal(await n("cliente_sessoes"), 0);
  // Rodar de novo não apaga mais nada.
  assert.equal((await limparDadosAntigos(db)).total, 0);
});

test("prazo configurável com piso de 30 dias", async () => {
  assert.equal(diasLimpeza({}), 60);
  assert.equal(diasLimpeza({ LIMPEZA_DIAS: "90" }), 90);
  assert.equal(diasLimpeza({ LIMPEZA_DIAS: "5" }), 60);
  assert.equal(diasLimpeza({ LIMPEZA_DIAS: "abc" }), 60);
  await assert.rejects(limparDadosAntigos(db, { dias: 1 }), /mínimo 30/);
  assert.equal((await limparDadosAntigos(db, { dias: 90, simular: true })).total, 0);
});

test("rota do cron só roda com o CRON_SECRET certo", () => {
  assert.equal(autorizado("Bearer abc", "abc"), true);
  assert.equal(autorizado("Bearer abd", "abc"), false);
  assert.equal(autorizado(null, "abc"), false);
  assert.equal(autorizado("Bearer ", ""), false);
});
