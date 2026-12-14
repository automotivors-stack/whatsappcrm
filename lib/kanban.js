// Fases do Kanban, na ordem. Compartilhado entre servidor e tela.
// As 10 primeiras formam o funil (Dashboard, conversão, área do cliente). As 2 últimas (29/11/2026) ficam fora dele:
// "Pipeline futuro" (retomar mais adiante) e "Sem perfil" (apagado pela limpeza depois de 60 dias na fase).

export const FASE_PIPELINE_FUTURO = "Pipeline futuro";
export const FASE_SEM_PERFIL = "Sem perfil";

export const FASES = [
  { id: "Contato Recebido", descricao: "Leads aprovados via WhatsApp do consultor" },
  // Cadência de abordagem (14/12/2026, decisão do consultor): entre "Contato Recebido" e "Interessado".
  { id: "Contato feito", descricao: "Primeiro contato do consultor feito" },
  { id: "Contato D3", descricao: "Novo contato da cadência (D3)" },
  { id: "Contato D4", descricao: "Novo contato da cadência (D4)" },
  { id: "Interessado", descricao: "Primeiro contato comercial estabelecido" },
  { id: "Avançado", descricao: "Proposta de taxas e condições em debate" },
  { id: "Conta em Análise", descricao: "Documentação no compliance/risco da adquirente" },
  { id: "Aprovado", descricao: "Fornecedor e taxas configurados" },
  { id: "Operando", descricao: "Integração concluída e primeiras liquidações" },
  { id: "Operando dentro das expectativas", descricao: "Volume prometido atingido sem alertas graves de MED" },
  { id: FASE_PIPELINE_FUTURO, descricao: "Clientes para retomar mais adiante", foraDoFunil: true },
  { id: FASE_SEM_PERFIL, descricao: "Fora do perfil; apagado 60 dias depois de entrar aqui", foraDoFunil: true },
];

export const NOMES_FASES = FASES.map((f) => f.id);
/** Só as fases do funil (1 a 10), na ordem. */
export const NOMES_FUNIL = FASES.filter((f) => !f.foraDoFunil).map((f) => f.id);
export const FASE_APROVADO = "Aprovado";
// Desde 30/11/2026 (decisão do consultor) o fornecedor é exigido a partir de "Operando": "Aprovado" aceita card sem ele.
const INDICE_EXIGE_FORNECEDOR = NOMES_FUNIL.indexOf("Operando");

export const foraDoFunil = (fase) => fase === FASE_PIPELINE_FUTURO || fase === FASE_SEM_PERFIL;

/** "Operando" e "Operando dentro das expectativas" exigem fornecedor definido. */
export function exigeFornecedor(fase) {
  const i = NOMES_FUNIL.indexOf(fase);
  return i >= INDICE_EXIGE_FORNECEDOR;
}

/** Toda fase exige data e horário do próximo contato para o card entrar nela, menos "Sem perfil". */
export const exigeProximoContato = (fase) => fase !== FASE_SEM_PERFIL;

/** Fases em que o consultor acompanha o volume e o MED reais. */
export const FASES_OPERACAO = ["Operando", "Operando dentro das expectativas"];
