// Limpeza de texto digitado no painel: tira caracteres de controle, junta espaços e corta no limite.
// Compartilhado entre servidor e tela.

export const MENSAGEM_LIMITE = 2000;

/**
 * @param {unknown} valor
 * @param {number} limite
 * @param {{ manterLinhas?: boolean }} [opcoes]  manterLinhas: preserva quebras de linha (observações)
 */
export function limparTexto(valor, limite, { manterLinhas = false } = {}) {
  let t = String(valor ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  t = manterLinhas
    ? t.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n")
    : t.replace(/\s+/g, " ");
  return t.trim().slice(0, limite);
}
