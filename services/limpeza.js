// Limpeza automática dos dados (Política de Privacidade: guarda de 2 meses). Aprovada pelo consultor em 29/11/2026.
// Depois de LIMPEZA_DIAS (padrão 60) sem movimento, apaga:
//   1. cards marcados como perdidos, ou na fase "Sem perfil", há mais desse prazo (com a agenda, as interações, o
//      histórico de contatos e o diagnóstico aprovado);
//   2. diagnósticos recusados (NÃO do consultor);
//   3. contas da área do cliente recusadas (com sessões e logins);
//   4. conversas de quem nunca virou card (mensagens, resumos da análise e contato), sem pendência aberta e sem mensagem no prazo;
//   5. registros de deduplicação do webhook (só ids de mensagem).
// Cards ativos no Kanban nunca são apagados. Tudo numa transação: ou apaga tudo, ou nada.

export const DIAS_PADRAO = 60;
/** Piso de segurança: um valor errado na configuração nunca apaga dados recentes. */
export const DIAS_MINIMO = 30;

export function diasLimpeza(env = process.env) {
  const v = Number(env.LIMPEZA_DIAS);
  return Number.isInteger(v) && v >= DIAS_MINIMO ? v : DIAS_PADRAO;
}

const PERDIDOS = `SELECT id FROM oportunidades
  WHERE (perdido_em IS NOT NULL AND perdido_em < datetime('now', ?1))
     OR (perdido_em IS NULL AND status_kanban = 'Sem perfil' AND COALESCE(fase_alterada_em, created_at) < datetime('now', ?1))`;
const RECUSADAS = `SELECT id FROM cliente_usuarios WHERE status_acesso = 'recusado' AND COALESCE(decidido_em, "updatedAt") < datetime('now', ?1)`;
// Sem card, sem nenhuma pendência (as recusadas antigas já saíram no passo anterior) e sem mensagem no prazo.
const SEM_CARD = `SELECT c.phone_number FROM contatos c
  WHERE NOT EXISTS (SELECT 1 FROM oportunidades o WHERE o.phone_number = c.phone_number)
    AND NOT EXISTS (SELECT 1 FROM aprovacoes_pendentes a WHERE a.phone_number = c.phone_number)
    AND COALESCE(c.updated_at, c.created_at) < datetime('now', ?1)
    AND NOT EXISTS (SELECT 1 FROM mensagens_historico m WHERE m.phone_number = c.phone_number AND m.created_at >= datetime('now', ?1))`;

/** [chave do relatório, SQL] na ordem certa: primeiro o que depende, depois o principal. */
const PASSOS = [
  ["agenda_de_perdidos", `DELETE FROM compromissos WHERE oportunidade_id IN (${PERDIDOS})`],
  ["interacoes_de_perdidos", `DELETE FROM interacoes_cliente WHERE oportunidade_id IN (${PERDIDOS})`],
  ["historico_de_perdidos", `DELETE FROM contatos_registrados WHERE oportunidade_id IN (${PERDIDOS})`],
  ["contas_desvinculadas", `UPDATE cliente_usuarios SET oportunidade_id = NULL WHERE oportunidade_id IN (${PERDIDOS})`],
  ["diagnosticos_de_perdidos", `DELETE FROM aprovacoes_pendentes WHERE oportunidade_id IN (${PERDIDOS})`],
  ["cards_perdidos", `DELETE FROM oportunidades WHERE id IN (${PERDIDOS})`],
  ["diagnosticos_recusados", `DELETE FROM aprovacoes_pendentes WHERE status = 'descartado' AND COALESCE(decidido_em, created_at) < datetime('now', ?1)`],
  ["sessoes_recusadas", `DELETE FROM cliente_sessoes WHERE "userId" IN (${RECUSADAS})`],
  ["logins_recusados", `DELETE FROM cliente_contas WHERE "userId" IN (${RECUSADAS})`],
  ["contas_recusadas", `DELETE FROM cliente_usuarios WHERE id IN (${RECUSADAS})`],
  ["analises_sem_card", `DELETE FROM conversas_analise WHERE phone_number IN (${SEM_CARD})`],
  ["mensagens_sem_card", `DELETE FROM mensagens_historico WHERE phone_number IN (${SEM_CARD})`],
  ["contatos_sem_card", `DELETE FROM contatos WHERE phone_number IN (${SEM_CARD})`],
  ["eventos_webhook", "DELETE FROM eventos_processados WHERE created_at < datetime('now', ?1)"],
];

/**
 * @param {{ dias?: number, simular?: boolean }} [opcoes]  simular: conta o que sairia e desfaz (nada é apagado)
 * @returns {Promise<{ dias: number, simulado: boolean, total: number, itens: Record<string, number> }>}
 */
export async function limparDadosAntigos(db, { dias = diasLimpeza(), simular = false } = {}) {
  if (!Number.isInteger(dias) || dias < DIAS_MINIMO) throw new Error(`Prazo da limpeza inválido (mínimo ${DIAS_MINIMO} dias).`);
  const prazo = `-${dias} days`;
  const itens = {};
  const tx = await db.transaction("write");
  try {
    for (const [chave, sql] of PASSOS) {
      const r = await tx.execute({ sql, args: [prazo] });
      itens[chave] = r.rowsAffected;
    }
    if (simular) await tx.rollback();
    else await tx.commit();
  } catch (erro) {
    if (!tx.closed) await tx.rollback();
    throw erro;
  } finally {
    tx.close();
  }
  const total = Object.entries(itens).filter(([k]) => k !== "contas_desvinculadas").reduce((s, [, n]) => s + n, 0);
  return { dias, simulado: simular, total, itens };
}
