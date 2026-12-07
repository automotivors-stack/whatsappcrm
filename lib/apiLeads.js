// Chamadas da tela à API de leads.

async function pedir(url, opcoes = {}) {
  const resp = await fetch(url, { cache: "no-store", ...opcoes });
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const erro = new Error(dados.error ?? "Não foi possível concluir.");
    erro.dados = dados; // ex.: a interação de falha devolvida pelos disparos
    erro.status = resp.status; // o servidor respondeu (sem status = a requisição não chegou)
    throw erro;
  }
  return dados;
}

const json = (metodo, corpo) => ({
  method: metodo,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(corpo),
});

export const listarLeads = () => pedir("/api/leads");

export const buscarDossie = (id) => pedir(`/api/leads/${encodeURIComponent(id)}`);

export function patchLead({ id, ...campos }) {
  return pedir(`/api/leads/${encodeURIComponent(id)}`, json("PATCH", campos));
}


export const enviarWhatsApp = (corpo) => pedir("/api/whatsapp/send", json("POST", corpo));

export const enviarEmail = (corpo) => pedir("/api/email/send", json("POST", corpo));

export function buscarMetricas(periodo, de, ate) {
  const q = new URLSearchParams({ periodo });
  if (periodo === "personalizado") {
    q.set("de", de);
    q.set("ate", ate);
  }
  return pedir(`/api/dashboard/metrics?${q}`);
}

export const listarPerdidos = () => pedir("/api/leads?perdidos=1");

export const marcarPerdido = (id, motivos, justificativa) =>
  pedir(`/api/leads/${encodeURIComponent(id)}/perda`, json("POST", { motivos, justificativa }));

export const reabrirPerdido = (id) => pedir(`/api/leads/${encodeURIComponent(id)}/perda`, { method: "DELETE" });

export const listarAprovacoes = () => pedir("/api/aprovacoes");

export const decidirAprovacao = (id, decisao) =>
  pedir(`/api/aprovacoes/${encodeURIComponent(id)}`, json("POST", { decisao }));

export const listarContasClientes = () => pedir("/api/contas-clientes");

export const decidirContaCliente = (id, decisao, oportunidadeId = null) =>
  pedir(`/api/contas-clientes/${encodeURIComponent(id)}`, json("POST", { decisao, oportunidadeId }));

export const listarContatosPausados = () => pedir("/api/contatos-pausados");

export const reativarContato = (telefone) => pedir("/api/contatos-pausados", json("POST", { telefone }));
export const pausarNumero = (telefone) => pedir("/api/contatos-pausados", json("POST", { telefone, acao: "pausar" }));
export const reiniciarConversa = (telefone) => pedir("/api/contatos-pausados", json("POST", { telefone, acao: "reiniciar" }));

export const criarLeadManual = (dados) => pedir("/api/leads", json("POST", dados));

export const listarCompromissos = (id) => pedir(`/api/leads/${encodeURIComponent(id)}/compromissos`);

export const criarCompromisso = (id, dados) => pedir(`/api/leads/${encodeURIComponent(id)}/compromissos`, json("POST", dados));

export const cancelarCompromisso = (id) => pedir(`/api/compromissos/${encodeURIComponent(id)}`, { method: "DELETE" });

export const listarContatosRegistrados = (id) => pedir(`/api/leads/${encodeURIComponent(id)}/contatos`);

export const registrarContato = (id, dados) => pedir(`/api/leads/${encodeURIComponent(id)}/contatos`, json("POST", dados));

export const apagarDadosCliente = (id, confirmacao) => pedir(`/api/leads/${encodeURIComponent(id)}/apagar`, json("POST", { confirmacao }));

export const editarDadosCard = (id, dados) => pedir(`/api/leads/${encodeURIComponent(id)}/dados`, json("PATCH", dados));
