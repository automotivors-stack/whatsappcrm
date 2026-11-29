// Histórico de contatos do card, contatos do dia (quadro em cédula) e aviso diário no WhatsApp do consultor.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrar } from "../lib/db.js";
import { listarContatosRegistrados, registrarContato } from "../services/contatosRegistrados.js";
import { contatosDoDia, enviarLembreteDiario, fimDoDiaBrasilia, textoLembrete } from "../services/lembreteContatos.js";
import { dadosAreaCliente } from "../services/contasClientes.js";

// 29/11/2026 08:00 em Brasília = 11:00 UTC
const AGORA = new Date("2026-11-29T11:00:00Z");
let pasta, db;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "crm-contatos-"));
  db = createClient({ url: `file:${join(pasta, "t.db")}` });
  await db.execute("PRAGMA foreign_keys = ON");
  await migrar(db);
  await db.execute(`INSERT INTO oportunidades (id, nome_ou_razao_social, nome_contato, whatsapp_contato, status_kanban, proximo_contato_em, perdido_em) VALUES
    (1, '[EXEMPLO] Atrasada', '[EXEMPLO] Ana', '5500900000001', 'Interessado', '2026-11-27 13:00:00', NULL),
    (2, '[EXEMPLO] Hoje', NULL, '5500900000002', 'Avançado', '2026-11-29 17:30:00', NULL),
    (3, '[EXEMPLO] Amanhã', NULL, NULL, 'Avançado', '2026-11-30 12:00:00', NULL),
    (4, '[EXEMPLO] Hoje 23h', NULL, NULL, 'Contato Recebido', '2026-11-30 02:00:00', NULL),
    (5, '[EXEMPLO] Sem perfil', NULL, NULL, 'Sem perfil', '2026-11-20 12:00:00', NULL),
    (6, '[EXEMPLO] Perdido', NULL, NULL, 'Interessado', '2026-11-20 12:00:00', '2026-11-25 12:00:00'),
    (7, '[EXEMPLO] Sem data', NULL, NULL, 'Contato Recebido', NULL, NULL)`);
});
afterEach(() => { db.close(); rmSync(pasta, { recursive: true, force: true }); });

test("fim do dia em Brasília", () => {
  assert.equal(fimDoDiaBrasilia(AGORA).toISOString(), "2026-11-30T03:00:00.000Z");
  // 23:30 de Brasília (já é dia 30 em UTC) ainda fecha no mesmo dia de Brasília
  assert.equal(fimDoDiaBrasilia(new Date("2026-11-30T02:30:00Z")).toISOString(), "2026-11-30T03:00:00.000Z");
});

test("contatos do dia: atrasados e de hoje; fora sem perfil, perdidos, sem data e os de amanhã", async () => {
  const r = await contatosDoDia(db, AGORA);
  assert.deepEqual(r.atrasados.map((i) => i.id), [1]);
  assert.deepEqual(r.hoje.map((i) => i.id), [2, 4]);
  assert.equal(r.atrasados[0].contato, "[EXEMPLO] Ana");
});

test("texto do aviso: grupos, horários em Brasília e telefone legível; nada para avisar = null", async () => {
  const t = textoLembrete(await contatosDoDia(db, AGORA), AGORA);
  assert.match(t, /Contatos de hoje, 29\/11/);
  assert.match(t, /🔴 \*Atrasados\* \(1\)\n• 27\/11 10:00 \*\[EXEMPLO\] Atrasada\* \(\[EXEMPLO\] Ana\) \(00\) 90000-0001/);
  assert.match(t, /🟡 \*Para hoje\* \(2\)\n• 14:30 \*\[EXEMPLO\] Hoje\*/);
  assert.match(t, /• 23:00 \*\[EXEMPLO\] Hoje 23h\*/);
  assert.equal(textoLembrete({ atrasados: [], hoje: [] }, AGORA), null);
});

test("aviso diário: manda uma vez por dia (chave de idempotência) e não manda quando não há nada", async () => {
  const enviados = [];
  const enviar = async (chat, texto, op) => enviados.push({ chat, texto, op });
  const r = await enviarLembreteDiario(db, { enviar, adminNumero: "5511932074177", agora: AGORA });
  assert.deepEqual(r, { atrasados: 1, hoje: 2, enviado: true });
  assert.equal(enviados[0].chat, "5511932074177@c.us");
  assert.equal(enviados[0].op.idempotencyKey, "lembrete-contatos-2026-11-29");
  await db.execute("UPDATE oportunidades SET proximo_contato_em = NULL WHERE true");
  assert.equal((await enviarLembreteDiario(db, { enviar, adminNumero: "5511932074177", agora: AGORA })).enviado, false);
  assert.equal(enviados.length, 1);
});

test("registrar contato: canal, anotação e próximo contato futuro; atualiza o card e entra no histórico", async () => {
  const futuro = new Date(Date.now() + 2 * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);
  await assert.rejects(registrarContato(db, 1, { canal: "telepatia", proximo_contato_em: `${futuro}T10:00` }), /como foi o contato/);
  await assert.rejects(registrarContato(db, 1, { canal: "ligacao" }), /Informe a data/);
  await assert.rejects(registrarContato(db, 1, { canal: "ligacao", proximo_contato_em: "2020-01-01T10:00" }), /futuros/);
  await assert.rejects(registrarContato(db, 5, { canal: "ligacao", proximo_contato_em: `${futuro}T10:00` }), /Sem perfil/);
  await assert.rejects(registrarContato(db, 6, { canal: "ligacao", proximo_contato_em: `${futuro}T10:00` }), /perdido/);
  await assert.rejects(registrarContato(db, 99, { canal: "ligacao", proximo_contato_em: `${futuro}T10:00` }), (e) => e.status === 404);

  const r = await registrarContato(db, 1, { canal: "ligacao", anotacao: "Pediu a proposta por e-mail.\nRetornar quinta.", proximo_contato_em: `${futuro}T10:00` });
  assert.equal(r.proximo_contato_em, `${futuro} 13:00:00`);
  assert.equal((await db.execute("SELECT proximo_contato_em FROM oportunidades WHERE id = 1")).rows[0].proximo_contato_em, `${futuro} 13:00:00`);
  await registrarContato(db, 1, { canal: "whatsapp", proximo_contato_em: `${futuro}T15:00` });
  const h = await listarContatosRegistrados(db, 1);
  assert.deepEqual(h.map((x) => x.canal), ["whatsapp", "ligacao"]);
  assert.equal(h[1].anotacao, "Pediu a proposta por e-mail.\nRetornar quinta.");
});

test("histórico de contatos é interno: nunca aparece na área do cliente", async () => {
  const futuro = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await registrarContato(db, 1, { canal: "ligacao", anotacao: "Anotação interna do consultor", proximo_contato_em: `${futuro}T10:00` });
  await db.execute(`INSERT INTO cliente_usuarios (id, name, email, "emailVerified", "createdAt", "updatedAt", status_acesso, oportunidade_id)
    VALUES ('u1', 'Ana', 'ana@x.example', 0, '2026-11-01', '2026-11-01', 'liberado', 1)`);
  const dados = await dadosAreaCliente(db, "u1");
  assert.ok(!JSON.stringify(dados).includes("Anotação interna"));
});
