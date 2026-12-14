// Conector do Claude (14/12/2026): servidor MCP em /api/mcp para o assistente do consultor (Claude Duet, claude.ai,
// Claude Desktop) ler e editar o CRM. Acesso por "Authorization: Bearer <CONECTOR_CLAUDE_CHAVE>" (proxy.js).
//
// O que o conector faz: lê cards, dossiê, agenda de contatos, métricas e conversas resumidas; cria cards (um ou em lote),
// muda a fase, edita dados, registra contatos e agenda compromissos. Usa as MESMAS funções do Kanban, então todas as
// regras valem: card com data de próximo contato futura para mudar de fase, fornecedor nas fases Operando, 409 para
// telefone que já tem card.
// O que ele NÃO faz (decisão de 14/12/2026, fica com o consultor na tela): apagar dados de cliente, marcar perdido,
// enviar WhatsApp ou e-mail, aprovar diagnósticos, mudar o modo do bot e mexer na precificação.

import { z } from "zod";
import { atualizarLead, ErroLeads, listarLeads, obterDossie, validarId } from "../services/leads.js";
import { criarLeadManual } from "../services/leadManual.js";
import { editarDadosCard, TEXTOS_EDITAVEIS } from "../services/editarCard.js";
import { CANAIS_CONTATO, listarContatosRegistrados, registrarContato } from "../services/contatosRegistrados.js";
import { criarCompromisso, DURACOES, listarCompromissos } from "../services/compromissos.js";
import { obterMetricas } from "../services/dashboard.js";
import { listarPendencias } from "../services/aprovacao.js";
import { NOMES_FASES } from "./kanban.js";
import { FORNECEDORES } from "./custosParceiros.js";
import { brasiliaParaDate, doBanco, paraBanco } from "./agenda.js";
import { paraCampoBrasilia } from "./proximoContato.js";

export const MAX_LOTE = 200;
const LIMITE_MENSAGENS = 100;
const FUSO_MS = 3 * 3600_000; // Brasília, UTC−3 (sem horário de verão desde 2019)

/** "AAAA-MM-DDTHH:MM" em Brasília da próxima hora cheia depois de `agora`. */
export function proximaHoraCheia(agora = new Date()) {
  const local = new Date(agora.getTime() - FUSO_MS);
  local.setUTCMinutes(0, 0, 0);
  local.setUTCHours(local.getUTCHours() + 1);
  return local.toISOString().slice(0, 16);
}

/** Data do próximo contato: a pedida ou, se já passou (ou é inválida e veio vazia), a próxima hora cheia de hoje. */
export function ajustarProximoContato(texto, agora = new Date()) {
  const data = brasiliaParaDate(String(texto ?? "").trim());
  if (data && data.getTime() > agora.getTime()) return { valor: String(texto).trim().slice(0, 16), ajustado: false };
  return { valor: proximaHoraCheia(agora), ajustado: true };
}

const resumoCard = (l) => ({
  id: l.id,
  empresa: l.nome_ou_razao_social,
  contato: l.nome_contato,
  telefone: l.whatsapp_contato || l.phone_number,
  email: l.email_contato,
  fase: l.status_kanban,
  fornecedor: l.fornecedor_operacao,
  proximo_contato: l.proximo_contato_em ? paraCampoBrasilia(l.proximo_contato_em) : null,
  perdido: Boolean(l.perdido_em),
});

/** Cria um card e, se pedido, move para a fase (com o fornecedor). Erros de regra voltam como ErroLeads. */
async function criarEMover(db, c, agora) {
  const proximo = ajustarProximoContato(c.proximo_contato_em, agora);
  const { id } = await criarLeadManual(db, {
    empresa: c.empresa,
    nome_contato: c.nome_contato,
    telefone: c.telefone,
    ...(c.email ? { email: c.email } : {}),
    proximo_contato_em: proximo.valor,
    ...(c.observacoes ? { observacoes: c.observacoes } : {}),
  });
  let aviso = proximo.ajustado ? `próximo contato ajustado para ${proximo.valor.replace("T", " ")}` : null;
  if (c.fase && c.fase !== "Contato Recebido") {
    try {
      await atualizarLead(db, { id, status_kanban: c.fase, ...(c.fornecedor ? { fornecedor_operacao: c.fornecedor } : {}) });
    } catch (e) {
      aviso = [aviso, `card criado em "Contato Recebido", mas não foi para "${c.fase}": ${e.message}`].filter(Boolean).join("; ");
    }
  }
  return { id, aviso };
}

const CARD_ENTRADA = {
  empresa: z.string().describe("Empresa ou nome do cliente"),
  nome_contato: z.string().describe("Nome da pessoa de contato"),
  telefone: z.string().describe("Telefone com DDD, ex.: +55 (11) 99999-9999"),
  email: z.string().optional(),
  proximo_contato_em: z.string().describe("Data e hora do próximo contato em Brasília, AAAA-MM-DDTHH:MM; se já passou, vira a próxima hora cheia"),
  fase: z.enum(NOMES_FASES).optional().describe("Fase do Kanban (padrão: Contato Recebido)"),
  fornecedor: z.enum(FORNECEDORES).optional().describe("Obrigatório em Operando e Operando dentro das expectativas"),
  observacoes: z.string().optional(),
};

/**
 * Ferramentas do conector. `executar(db, args)` devolve um objeto (vira JSON para o Claude) ou lança ErroLeads.
 * `leitura` true = só lê (readOnlyHint).
 */
export const FERRAMENTAS = [
  {
    nome: "listar_cards",
    titulo: "Listar cards do Kanban",
    descricao: "Lista os cards ativos do Kanban (ou os perdidos), com filtros por fase, fornecedor e busca por nome ou documento. Para os detalhes de um card, use ver_card.",
    leitura: true,
    entrada: {
      fase: z.enum(NOMES_FASES).optional(),
      fornecedor: z.enum([...FORNECEDORES, "sem_parceiro"]).optional(),
      busca: z.string().max(100).optional().describe("Parte do nome/razão social ou do documento"),
      perdidos: z.boolean().optional().describe("true lista só os perdidos"),
    },
    async executar(db, a) {
      const cards = await listarLeads(db, { status: a.fase, fornecedor: a.fornecedor, busca: a.busca, perdidos: a.perdidos === true });
      return { total: cards.length, cards: cards.map(resumoCard) };
    },
  },
  {
    nome: "ver_card",
    titulo: "Ver card completo",
    descricao: "Dossiê de um card: todos os dados, diagnóstico, precificação, conversa do WhatsApp (últimas mensagens), interações, contatos registrados e compromissos.",
    leitura: true,
    entrada: { id: z.number().int().positive() },
    async executar(db, a) {
      const { lead, mensagens, interacoes } = await obterDossie(db, validarId(a.id));
      const [contatos, compromissos] = await Promise.all([listarContatosRegistrados(db, a.id), listarCompromissos(db, a.id)]);
      return {
        card: { ...lead, proximo_contato_brasilia: lead.proximo_contato_em ? paraCampoBrasilia(lead.proximo_contato_em) : null },
        conversa: mensagens.slice(-LIMITE_MENSAGENS).map((m) => ({ quem: m.role, texto: m.content, em: m.created_at })),
        interacoes,
        contatos_registrados: contatos,
        compromissos,
      };
    },
  },
  {
    nome: "agenda_de_contatos",
    titulo: "Agenda de contatos",
    descricao: "Cards com próximo contato atrasado ou marcado até o fim do dia daqui a `dias` dias (0 = só hoje), em ordem de horário.",
    leitura: true,
    entrada: { dias: z.number().int().min(0).max(30).optional() },
    async executar(db, a, agora = new Date()) {
      const local = new Date(agora.getTime() - FUSO_MS);
      local.setUTCHours(24, 0, 0, 0);
      local.setUTCDate(local.getUTCDate() + (a.dias ?? 0));
      const ate = paraBanco(new Date(local.getTime() + FUSO_MS));
      const { rows } = await db.execute({
        sql: `SELECT * FROM oportunidades WHERE perdido_em IS NULL AND proximo_contato_em IS NOT NULL AND proximo_contato_em < ?
              ORDER BY proximo_contato_em LIMIT 300`,
        args: [ate],
      });
      return rows.map((r) => ({
        ...resumoCard({ ...r, id: Number(r.id) }),
        atrasado: doBanco(r.proximo_contato_em).getTime() <= agora.getTime(),
      }));
    },
  },
  {
    nome: "metricas",
    titulo: "Métricas do dashboard",
    descricao: "Números do dashboard: carteira, fases e conversão, perdas por motivo, operação e lucro. periodo: mes (padrão), 60d, 90d, 120d ou personalizado (com de/ate em AAAA-MM-DD).",
    leitura: true,
    entrada: {
      periodo: z.string().optional(),
      de: z.string().optional(),
      ate: z.string().optional(),
    },
    async executar(db, a) {
      return obterMetricas(db, { periodo: a.periodo ?? "mes", de: a.de, ate: a.ate });
    },
  },
  {
    nome: "conversas_e_pendencias",
    titulo: "Conversas resumidas e diagnósticos aguardando",
    descricao: "Resumos de conversas guardados pelo consultor (RESUMO no WhatsApp) que ainda não viraram card, e diagnósticos aguardando aprovação.",
    leitura: true,
    entrada: {},
    async executar(db) {
      const { rows } = await db.execute(
        `SELECT a.id, a.phone_number, c.nome, a.resumo, a.decidido_em FROM conversas_analise a
         LEFT JOIN contatos c ON c.phone_number = a.phone_number
         WHERE a.status = 'resumo' AND NOT EXISTS (SELECT 1 FROM oportunidades o WHERE o.phone_number = a.phone_number)
         ORDER BY a.id DESC LIMIT 100`,
      );
      return {
        conversas_resumidas: rows.map((r) => ({ id: Number(r.id), telefone: r.phone_number, nome: r.nome, resumo: r.resumo, em: r.decidido_em })),
        diagnosticos_aguardando: await listarPendencias(db),
      };
    },
  },
  {
    nome: "criar_card",
    titulo: "Criar card",
    descricao: "Cria um card no Kanban (cadastro manual: o contato nasce com a IA pausada) e, se pedido, move para a fase. Telefone que já tem card dá erro 409. Não envia mensagem a ninguém.",
    leitura: false,
    entrada: CARD_ENTRADA,
    async executar(db, a, agora = new Date()) {
      return criarEMover(db, a, agora);
    },
  },
  {
    nome: "importar_cards",
    titulo: "Importar cards em lote",
    descricao: `Cria até ${MAX_LOTE} cards de uma vez, com as mesmas regras de criar_card. Telefone que já tem card ou diagnóstico aguardando fica de fora (lista "ja_existem"). Devolve criados, já existentes e erros. Não envia mensagem a ninguém.`,
    leitura: false,
    entrada: { cards: z.array(z.object(CARD_ENTRADA)).min(1).max(MAX_LOTE) },
    async executar(db, a, agora = new Date()) {
      const criados = [];
      const ja_existem = [];
      const erros = [];
      for (const c of a.cards) {
        try {
          const r = await criarEMover(db, c, agora);
          criados.push({ id: r.id, empresa: c.empresa, ...(r.aviso ? { aviso: r.aviso } : {}) });
        } catch (e) {
          if (e instanceof ErroLeads && e.status === 409) ja_existem.push({ empresa: c.empresa, telefone: c.telefone, motivo: e.message });
          else if (e instanceof ErroLeads) erros.push({ empresa: c.empresa, telefone: c.telefone, motivo: e.message });
          else throw e;
        }
      }
      return { total: a.cards.length, criados: criados.length, ja_existentes: ja_existem.length, com_erro: erros.length, lista_criados: criados, ja_existem, erros };
    },
  },
  {
    nome: "mover_card",
    titulo: "Mudar a fase do card",
    descricao: "Muda o card de fase. Toda fase (menos Sem perfil) exige data e hora futuras do próximo contato; em Operando exige fornecedor. Pode também definir só o próximo contato.",
    leitura: false,
    entrada: {
      id: z.number().int().positive(),
      fase: z.enum(NOMES_FASES).optional(),
      proximo_contato_em: z.string().optional().describe("Brasília, AAAA-MM-DDTHH:MM, futura"),
      fornecedor: z.enum(FORNECEDORES).optional(),
    },
    async executar(db, a) {
      const entrada = { id: validarId(a.id) };
      if (a.fase) entrada.status_kanban = a.fase;
      if (a.proximo_contato_em) entrada.proximo_contato_em = a.proximo_contato_em;
      if (a.fornecedor) entrada.fornecedor_operacao = a.fornecedor;
      if (Object.keys(entrada).length === 1) throw new ErroLeads("Informe a fase, o próximo contato ou o fornecedor.", 400);
      const r = await atualizarLead(db, entrada);
      return resumoCard(r?.lead ?? r);
    },
  },
  {
    nome: "editar_card",
    titulo: "Editar dados do card",
    descricao: `Edita os dados do card: empresa, telefone de contato, email e ${Object.keys(TEXTOS_EDITAVEIS).join(", ")}. Texto vazio apaga o campo.`,
    leitura: false,
    entrada: {
      id: z.number().int().positive(),
      campos: z.record(z.string(), z.string()).describe("Ex.: { \"volume_mensal\": \"R$ 80 mil\", \"email\": \"a@b.com\" }"),
    },
    async executar(db, a) {
      await editarDadosCard(db, a.id, a.campos);
      return { ok: true, id: a.id };
    },
  },
  {
    nome: "registrar_contato",
    titulo: "Registrar contato feito",
    descricao: "Registra no card um contato feito com o cliente (canal, anotação) e a data do próximo contato (obrigatória e futura). Uso interno: não envia nada ao cliente.",
    leitura: false,
    entrada: {
      id: z.number().int().positive(),
      canal: z.enum(CANAIS_CONTATO.map((c) => c.id)),
      anotacao: z.string().optional(),
      proximo_contato_em: z.string().describe("Brasília, AAAA-MM-DDTHH:MM, futura"),
    },
    async executar(db, a) {
      const r = await registrarContato(db, a.id, { canal: a.canal, anotacao: a.anotacao, proximo_contato_em: a.proximo_contato_em });
      return { ok: true, registro: r.registro };
    },
  },
  {
    nome: "agendar_compromisso",
    titulo: "Agendar compromisso",
    descricao: "Cria um compromisso na agenda do card (reunião, ligação). Não envia convite nem mensagem ao cliente.",
    leitura: false,
    entrada: {
      id: z.number().int().positive(),
      titulo: z.string(),
      inicio: z.string().describe("Brasília, AAAA-MM-DDTHH:MM"),
      duracao_min: z.union(DURACOES.map((d) => z.literal(d))).optional(),
      local: z.string().optional(),
      descricao: z.string().optional(),
    },
    async executar(db, a) {
      const { id, ...resto } = a;
      return criarCompromisso(db, validarId(id), resto);
    },
  },
];

/** Executa uma ferramenta e monta o resultado MCP (erros de regra voltam como texto, sem derrubar a conversa). */
export async function executarFerramenta(db, nome, args, agora = new Date()) {
  const f = FERRAMENTAS.find((x) => x.nome === nome);
  if (!f) return { isError: true, content: [{ type: "text", text: `Ferramenta desconhecida: ${nome}` }] };
  try {
    const saida = await f.executar(db, args ?? {}, agora);
    return { content: [{ type: "text", text: JSON.stringify(saida) }] };
  } catch (e) {
    if (e instanceof ErroLeads) return { isError: true, content: [{ type: "text", text: `Erro (${e.status}): ${e.message}` }] };
    console.error(`[conector] ${nome} falhou: ${e?.message ?? e}`);
    return { isError: true, content: [{ type: "text", text: "Erro interno no CRM. Tente de novo em instantes." }] };
  }
}
