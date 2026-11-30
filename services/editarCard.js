// Editar os dados do card pelo Kanban (pedido do consultor, 30/11/2026): empresa, contato, telefone, e-mail, documento e
// as respostas do diagnóstico. O telefone editado é o de contato (whatsapp_contato), usado na capa e nos disparos; a
// conversa com o bot continua ligada ao número que falou com ele (phone_number), que não muda aqui.

import { MENSAGEM_LIMITE, limparTexto } from "../lib/textoLivre.js";
import { normalizarTelefoneBR } from "../lib/telefone.js";
import { ErroLeads, obterDossie, validarId } from "./leads.js";

const EMAIL_VALIDO = /^[^\s@<>,;"()]+@[^\s@<>,;"()]+\.[^\s@<>,;"()]{2,}$/;

/** Campos de texto livre do diagnóstico → limite de caracteres. Vazio apaga o campo. */
export const TEXTOS_EDITAVEIS = {
  nome_contato: 120,
  documento: 30,
  tipo_pessoa: 40,
  descricao_negocio: 300,
  volume_mensal: 120,
  ticket_medio: 120,
  metodos_pagamento: 300,
  onde_opera_hoje: 200,
  taxas_atuais: 300,
  limite_por_venda: 120,
  limite_saque_diario: 120,
  tipo_integracao: 120,
};
const PERMITIDOS = ["empresa", "telefone", "email", ...Object.keys(TEXTOS_EDITAVEIS)];

/**
 * @param {object} entrada  só os campos que mudam: empresa, telefone, email e os de TEXTOS_EDITAVEIS
 * @returns {Promise<object>} o card atualizado
 */
export async function editarDadosCard(db, idCard, entrada) {
  const id = validarId(idCard);
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) throw new ErroLeads("Corpo inválido.", 400);
  const desconhecidos = Object.keys(entrada).filter((k) => !PERMITIDOS.includes(k));
  if (desconhecidos.length) throw new ErroLeads(`Campo não editável: ${desconhecidos.join(", ")}.`, 400);

  const sets = [];
  const args = [];
  const erros = {};
  if (Object.hasOwn(entrada, "empresa")) {
    const empresa = limparTexto(entrada.empresa, 120);
    if (!empresa || empresa.length < 2) erros.empresa = "Informe a empresa.";
    sets.push("nome_ou_razao_social = ?");
    args.push(empresa);
  }
  if (Object.hasOwn(entrada, "telefone")) {
    const bruto = String(entrada.telefone ?? "").trim();
    const tel = bruto ? normalizarTelefoneBR(bruto) : null;
    if (bruto && !tel) erros.telefone = "Telefone com DDD, ex.: (11) 99999-9999.";
    sets.push("whatsapp_contato = ?");
    args.push(tel);
  }
  if (Object.hasOwn(entrada, "email")) {
    const email = limparTexto(entrada.email, 254).toLowerCase();
    if (email && !EMAIL_VALIDO.test(email)) erros.email = "E-mail inválido.";
    sets.push("email_contato = ?");
    args.push(email || null);
  }
  for (const [campo, limite] of Object.entries(TEXTOS_EDITAVEIS)) {
    if (!Object.hasOwn(entrada, campo)) continue;
    const manterLinhas = campo === "descricao_negocio";
    sets.push(`${campo} = ?`); // nome de coluna vem da lista fixa acima (regra 7)
    args.push(limparTexto(entrada[campo], Math.min(limite, MENSAGEM_LIMITE), { manterLinhas }) || null);
  }
  if (Object.keys(erros).length) throw new ErroLeads(Object.values(erros)[0], 400, { erros });
  if (!sets.length) throw new ErroLeads("Nada para atualizar.", 400);

  const r = await db.execute({ sql: `UPDATE oportunidades SET ${sets.join(", ")} WHERE id = ?`, args: [...args, id] });
  if (!r.rowsAffected) throw new ErroLeads("Oportunidade não encontrada", 404);
  return (await obterDossie(db, id)).lead;
}
