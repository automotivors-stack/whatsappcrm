// Cadastro manual de clientes que chegaram por fora do WhatsApp (indicação, telefone, e-mail, evento…).
// O consultor cadastra no Kanban e o card nasce em "Contato Recebido": o próprio cadastro pelo consultor é a
// aprovação humana da regra 1 (não passa pelo SIM/NÃO, que existe para o que a IA traz).
// O contato fica com a IA PAUSADA (regra 2): se esse cliente mandar mensagem para o bot, quem responde é o consultor,
// até ele reativar a IA na ficha.

import { MENSAGEM_LIMITE, limparTexto } from "../lib/textoLivre.js";
import { normalizarTelefoneBR } from "../lib/telefone.js";
import { ErroLeads, MODO_HUMANO, lerTransacoesDia } from "./leads.js";
import { lerProximoContato } from "../lib/proximoContato.js";

export const METODOS_PAGAMENTO = ["Pix", "Pix automático", "Cartão de crédito", "Boleto", "Saque em cripto"];
export const TIPOS_PESSOA = ["PJ", "PF"];
export const TIPOS_INTEGRACAO = ["API", "Checkout"];
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Campos de texto curtos do formulário → coluna em `oportunidades`. */
const TEXTOS = {
  descricao_negocio: "descrição do negócio",
  volume_mensal: "volume mensal",
  ticket_medio: "ticket médio",
  onde_opera_hoje: "parceiro atual",
  taxas_atuais: "taxas atuais",
  limite_por_venda: "limite por venda",
  limite_saque_diario: "limite de saque diário",
};

/**
 * Valida e normaliza o formulário. Obrigatórios: empresa, nome do contato, telefone e próximo contato (data e
 * horário futuros, decisão do consultor em 29/11/2026); o resto é opcional
 * (o consultor completa depois, se quiser).
 * @returns {{ dados: object } | { erros: Record<string,string> }}
 */
export function validarLeadManual(entrada, agora = new Date()) {
  if (!entrada || typeof entrada !== "object") return { erros: { geral: "Formulário inválido." } };
  const erros = {};
  const dados = {};

  dados.nome_ou_razao_social = limparTexto(entrada.empresa, 120);
  if (!dados.nome_ou_razao_social || dados.nome_ou_razao_social.length < 2) erros.empresa = "Informe a empresa.";
  dados.nome_contato = limparTexto(entrada.nome_contato, 120);
  if (!dados.nome_contato || dados.nome_contato.length < 2) erros.nome_contato = "Informe o nome do contato.";

  dados.telefone = normalizarTelefoneBR(entrada.telefone);
  if (!dados.telefone) erros.telefone = "Telefone com DDD, ex.: (11) 99999-9999.";

  const email = limparTexto(entrada.email, 254);
  if (email && !EMAIL_VALIDO.test(email)) erros.email = "E-mail inválido.";
  dados.email_contato = email ? email.toLowerCase() : null;

  for (const campo of Object.keys(TEXTOS)) dados[campo] = limparTexto(entrada[campo], 200) || null;

  const metodos = Array.isArray(entrada.metodos_pagamento) ? entrada.metodos_pagamento : [];
  const invalidos = metodos.filter((m) => !METODOS_PAGAMENTO.includes(m));
  if (invalidos.length) erros.metodos_pagamento = "Método de pagamento inválido.";
  dados.metodos_pagamento = metodos.length ? METODOS_PAGAMENTO.filter((m) => metodos.includes(m)).join(", ") : null;

  dados.tipo_pessoa = entrada.tipo_pessoa ? String(entrada.tipo_pessoa) : null;
  if (dados.tipo_pessoa && !TIPOS_PESSOA.includes(dados.tipo_pessoa)) erros.tipo_pessoa = "Escolha PJ ou PF.";
  dados.tipo_integracao = entrada.tipo_integracao ? String(entrada.tipo_integracao) : null;
  if (dados.tipo_integracao && !TIPOS_INTEGRACAO.includes(dados.tipo_integracao)) erros.tipo_integracao = "Escolha API ou Checkout.";

  dados.observacoes = limparTexto(entrada.observacoes, MENSAGEM_LIMITE, { manterLinhas: true }) || null;

  const proximo = lerProximoContato(entrada.proximo_contato_em, agora);
  if (proximo.erro) erros.proximo_contato_em = proximo.erro;
  else dados.proximo_contato_em = proximo.valor;
  try {
    dados.transacoes_dia = lerTransacoesDia(entrada.transacoes_dia);
  } catch (e) {
    erros.transacoes_dia = e.message;
  }

  return Object.keys(erros).length ? { erros } : { dados };
}

const COLUNAS = [
  "nome_ou_razao_social", "nome_contato", "email_contato", "descricao_negocio", "volume_mensal", "ticket_medio",
  "metodos_pagamento", "tipo_pessoa", "onde_opera_hoje", "taxas_atuais", "limite_por_venda", "limite_saque_diario",
  "tipo_integracao", "observacoes", "proximo_contato_em", "transacoes_dia",
];

/** Cria contato (se não existir) e card em "Contato Recebido". @returns {Promise<{ id: number }>} */
export async function criarLeadManual(db, entrada) {
  const r = validarLeadManual(entrada);
  if (r.erros) throw new ErroLeads(Object.values(r.erros)[0], 400, { erros: r.erros });
  const d = r.dados;

  const conflito = await db.execute({
    sql: `SELECT (SELECT id FROM oportunidades WHERE phone_number = ? ORDER BY id DESC LIMIT 1) AS card,
                 (SELECT id FROM aprovacoes_pendentes WHERE phone_number = ? AND status = 'aguardando' LIMIT 1) AS pendente`,
    args: [d.telefone, d.telefone],
  });
  const { card, pendente } = conflito.rows[0];
  if (card != null) throw new ErroLeads(`Já existe um card para este telefone (card #${Number(card)}).`, 409, { oportunidadeId: Number(card) });
  if (pendente != null) throw new ErroLeads("Este telefone tem um diagnóstico aguardando aprovação: aprove pelo aviso no topo do Kanban.", 409);

  const [, , inserido] = await db.batch(
    [
      {
        sql: `INSERT INTO contatos (phone_number, nome, origem, status_relacionamento, triagem) VALUES (?, ?, 'manual', ?, 'comercial')
              ON CONFLICT (phone_number) DO UPDATE SET nome = COALESCE(contatos.nome, excluded.nome),
                origem = COALESCE(contatos.origem, excluded.origem), triagem = COALESCE(contatos.triagem, excluded.triagem),
                updated_at = CURRENT_TIMESTAMP`,
        args: [d.telefone, d.nome_contato, MODO_HUMANO],
      },
      {
        // Contato que já existia (ex.: conversou com o bot) também fica com a IA pausada: o consultor assume.
        sql: "UPDATE contatos SET status_relacionamento = ? WHERE phone_number = ?",
        args: [MODO_HUMANO, d.telefone],
      },
      {
        sql: `INSERT INTO oportunidades (phone_number, whatsapp_contato, ${COLUNAS.join(", ")}, origem_card, status_kanban)
              VALUES (?, ?, ${COLUNAS.map(() => "?").join(", ")}, 'manual', 'Contato Recebido') RETURNING id`,
        args: [d.telefone, d.telefone, ...COLUNAS.map((c) => d[c] ?? null)],
      },
    ],
    "write",
  );
  return { id: Number(inserido.rows[0].id) };
}
