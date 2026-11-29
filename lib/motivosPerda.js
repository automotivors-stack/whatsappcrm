// Motivos de cliente perdido (decisão do consultor, 29/11/2026). Compartilhado entre servidor e tela.
export const MOTIVOS_PERDA = [
  { id: "outra_empresa", rotulo: "Optou por outra empresa" },
  { id: "cashout_outras_chaves", rotulo: "Precisava de cashout para outras chaves" },
  { id: "conta_reprovada", rotulo: "Conta reprovada" },
  { id: "outros", rotulo: "Outros" },
];

export const rotuloMotivo = (id) => MOTIVOS_PERDA.find((m) => m.id === id)?.rotulo ?? id;
