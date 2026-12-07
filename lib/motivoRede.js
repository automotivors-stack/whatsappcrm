// Motivo, em português, de um erro de rede do fetch ("fetch failed" esconde a causa em erro.cause). 07/12/2026.

/** Texto curto, em português, para o erro de rede do fetch (o motivo real fica em erro.cause). */
export function motivoRede(erro) {
  const causa = erro?.cause ?? {};
  const codigo = causa.code ?? erro?.code ?? erro?.name ?? "desconhecido";
  const textos = {
    ENOTFOUND: "o endereço do OpenWA não existe no DNS (confira OPENWA_BASE_URL)",
    EAI_AGAIN: "falha temporária de DNS",
    ECONNREFUSED: "o servidor recusou a conexão (porta fechada ou serviço parado)",
    ECONNRESET: "a conexão foi derrubada no meio",
    ETIMEDOUT: "o servidor não respondeu a tempo (rota de rede ou firewall)",
    UND_ERR_CONNECT_TIMEOUT: "o servidor não respondeu a tempo (rota de rede ou firewall)",
    TimeoutError: "o servidor não respondeu a tempo (rota de rede ou firewall)",
    CERT_HAS_EXPIRED: "o certificado HTTPS do OpenWA venceu",
    DEPTH_ZERO_SELF_SIGNED_CERT: "o certificado HTTPS do OpenWA não é válido",
    ERR_TLS_CERT_ALTNAME_INVALID: "o certificado HTTPS não é deste endereço",
  };
  return { codigo, texto: textos[codigo] ?? `erro de rede (${String(causa.message ?? erro?.message ?? "").slice(0, 160)})` };
}
