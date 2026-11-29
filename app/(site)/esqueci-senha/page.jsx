// Pedir link para redefinir a senha da área do cliente (público no proxy.js; não lê dados do CRM).
import { Moldura } from "../../../components/cliente/Moldura.jsx";
import { PedirLink } from "../../../components/cliente/FormulariosSenha.jsx";
import { emailConfigurado } from "../../../lib/emailsCliente.js";
import { WHATSAPP_URL } from "../../../content/contato.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Esqueci a senha · Let's Touch Base.", robots: { index: false } };

export default function EsqueciSenha() {
  return (
    <Moldura>
      <h1 className="font-ltb-titulo text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">Esqueci a senha</h1>
      {emailConfigurado() ? (
        <>
          <p className="mt-3 text-slate-300">Informe o e-mail da sua conta e enviamos um link para criar uma nova senha.</p>
          <PedirLink />
        </>
      ) : (
        <p className="mt-3 text-slate-300">
          No momento a troca de senha é feita pela nossa equipe. Fale com a gente pelo{" "}
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-ltb-blue-soft underline underline-offset-4">WhatsApp</a>.
        </p>
      )}
      <p className="mt-6 text-center text-sm text-slate-300">
        <a href="/entrar" className="font-semibold text-ltb-blue-soft underline-offset-4 hover:underline">Voltar para Entrar</a>
      </p>
    </Moldura>
  );
}
