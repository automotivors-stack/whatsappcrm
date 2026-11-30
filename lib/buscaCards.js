// Busca de cards no Kanban (pedido do consultor, 30/11/2026). Compartilhado com os testes.

/** Texto sem acento e em minúsculas, para a busca. */
const normalizar = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca por nome (empresa ou contato), e-mail, documento ou telefone (só os dígitos, com ou sem DDI). */
export function passaNaBusca(lead, termo) {
  const t = normalizar(termo).trim();
  if (!t) return true;
  const textos = [lead.nome_ou_razao_social, lead.nome_contato, lead.nome_perfil, lead.email_contato, lead.documento];
  if (textos.some((x) => normalizar(x).includes(t))) return true;
  const digitos = t.replace(/\D/g, "");
  if (digitos.length >= 3 && digitos.length === t.replace(/[\s().+-]/g, "").length) {
    const nums = [lead.whatsapp_contato, lead.phone_number, lead.documento].map((x) => String(x ?? "").replace(/\D/g, ""));
    return nums.some((n) => n.includes(digitos));
  }
  return false;
}
