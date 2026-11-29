// E-mails da área do cliente (redefinição de senha e acesso liberado). Só são enviados com o Resend configurado
// (RESEND_API_KEY e RESEND_FROM_EMAIL); sem ele, a tela oferece o WhatsApp como alternativa.

export function emailConfigurado(env = process.env) {
  return Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL);
}

const escapar = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const primeiroNome = (nome) => String(nome ?? "").trim().split(/\s+/)[0] || "";

function moldura(titulo, paragrafosHtml, botao) {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#F8FAFC;font-family:Inter,Arial,sans-serif;color:#0B1F44">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="font-weight:800;font-size:18px;margin:0 0 24px">Let’s Touch Base<span style="color:#22C55E">.</span></p>
<h1 style="font-size:22px;margin:0 0 16px">${escapar(titulo)}</h1>
${paragrafosHtml}
${botao ? `<p style="margin:28px 0"><a href="${escapar(botao.url)}" style="background:#2563EB;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">${escapar(botao.texto)}</a></p>` : ""}
<p style="font-size:12px;color:#64748B;margin-top:32px">Se você não pediu este e-mail, pode ignorá-lo.</p>
</div></body></html>`;
}

const p = (t) => `<p style="font-size:15px;line-height:1.6;margin:0 0 12px">${escapar(t)}</p>`;

export function emailRedefinirSenha({ nome, url }) {
  const ola = primeiroNome(nome) ? `Olá, ${primeiroNome(nome)}!` : "Olá!";
  const linhas = [ola, "Recebemos um pedido para redefinir a senha da sua área do cliente.", "O link vale por 1 hora."];
  return {
    assunto: "Redefinir sua senha · Let’s Touch Base",
    html: moldura("Redefinir sua senha", linhas.map(p).join(""), { url, texto: "Criar nova senha" }),
    texto: `${linhas.join("\n")}\n\nCriar nova senha: ${url}\n\nSe você não pediu este e-mail, pode ignorá-lo.`,
  };
}

export function emailAcessoLiberado({ nome, url }) {
  const ola = primeiroNome(nome) ? `Olá, ${primeiroNome(nome)}!` : "Olá!";
  const linhas = [ola, "Seu acesso à área do cliente da Let’s Touch Base foi liberado.", "Por lá você acompanha o andamento do seu atendimento e as mensagens que já recebeu."];
  return {
    assunto: "Seu acesso foi liberado · Let’s Touch Base",
    html: moldura("Acesso liberado", linhas.map(p).join(""), { url, texto: "Entrar na área do cliente" }),
    texto: `${linhas.join("\n")}\n\nEntrar: ${url}`,
  };
}
