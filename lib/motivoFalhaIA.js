// Motivo provável de uma falha da IA (Anthropic), em português, para o consultor agir sem precisar dos registros da
// Vercel (que no plano gratuito só guardam 1 hora). Criado em 02/12/2026, depois de uma falha sem causa visível.
// Só usa o tipo e a mensagem do erro da API, que não trazem dados de clientes.

const curta = (t) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 180);

/** @returns {{ codigo: string, texto: string }} */
export function motivoFalhaIA(erro) {
  const status = Number(erro?.status) || null;
  const tipo = erro?.error?.error?.type ?? erro?.error?.type ?? "";
  const msg = String(erro?.error?.error?.message ?? erro?.message ?? erro ?? "");
  const nome = String(erro?.name ?? erro?.constructor?.name ?? "");

  if (/timeout/i.test(nome) || /timed? ?out|tempo esgotado/i.test(msg)) {
    return { codigo: "tempo", texto: "a IA demorou demais para responder (tempo esgotado). Costuma ser passageiro." };
  }
  if (/connection/i.test(nome) && !status) {
    return { codigo: "conexao", texto: "sem conexão com a Anthropic no momento. Costuma ser passageiro." };
  }
  if (status === 401 || tipo === "authentication_error") {
    return { codigo: "chave", texto: "chave da Anthropic inválida ou apagada. Gere uma nova em console.anthropic.com → API Keys e troque ANTHROPIC_API_KEY na Vercel." };
  }
  if (/credit balance|billing|purchase credits|insufficient/i.test(msg)) {
    return { codigo: "creditos", texto: "sem créditos na Anthropic. Adicione saldo em console.anthropic.com → Billing." };
  }
  if (status === 403 || tipo === "permission_error") {
    return { codigo: "permissao", texto: `a chave da Anthropic não tem permissão para esse uso (${curta(msg)}).` };
  }
  if (status === 429 || tipo === "rate_limit_error") {
    return /spend|limit|usage|quota/i.test(msg)
      ? { codigo: "teto", texto: `limite de gasto ou de uso da Anthropic atingido. Confira em console.anthropic.com → Settings → Limits (${curta(msg)}).` }
      : { codigo: "ritmo", texto: "muitas chamadas seguidas à Anthropic. Costuma passar em alguns minutos." };
  }
  if (status === 404 || tipo === "not_found_error") {
    return { codigo: "modelo", texto: `modelo da IA não encontrado. Confira AGENTE_MODELO na Vercel (${curta(msg)}).` };
  }
  if (status === 529 || tipo === "overloaded_error" || (status && status >= 500) || /overloaded/i.test(msg)) {
    return { codigo: "instabilidade", texto: "instabilidade na própria Anthropic. Costuma passar sozinha." };
  }
  if (status === 400 || tipo === "invalid_request_error") {
    return { codigo: "pedido", texto: `a Anthropic recusou o formato do pedido (${curta(msg)}). Avise o suporte técnico.` };
  }
  if (/recusou/i.test(msg)) return { codigo: "recusa", texto: "a IA se recusou a responder essa conversa." };
  return { codigo: "desconhecido", texto: `erro inesperado (${curta(msg) || "sem detalhe"}).` };
}
