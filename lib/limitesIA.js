// Teto de uso da IA (revisão de segurança aprovada pelo consultor em 29/11/2026): protege a conta da Anthropic de
// mensagens enormes e de quem manda mensagens sem parar.
//  - Cada mensagem recebida vai para a IA (e para o histórico) com no máximo IA_MAX_CARACTERES (padrão 2.000).
//  - Passando de IA_RESPOSTAS_POR_HORA respostas da IA ao mesmo contato em 1 hora (padrão 30), a IA fica em silêncio,
//    o contato é pausado (regra 2: só o consultor reativa) e o consultor recebe um aviso.

export function configLimitesIA(env = process.env) {
  const hora = Number(env.IA_RESPOSTAS_POR_HORA);
  const chars = Number(env.IA_MAX_CARACTERES);
  return {
    respostasPorHora: Number.isInteger(hora) && hora >= 5 && hora <= 500 ? hora : 30,
    maxCaracteres: Number.isInteger(chars) && chars >= 200 && chars <= 20_000 ? chars : 2000,
  };
}

/** Corta o texto no limite, marcando o corte. */
export function cortarMensagem(texto, limite) {
  const t = String(texto ?? "");
  return t.length > limite ? `${t.slice(0, limite)}… [mensagem cortada: passou de ${limite} caracteres]` : t;
}
