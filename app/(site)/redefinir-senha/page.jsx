// Criar nova senha pelo link recebido por e-mail (público no proxy.js; o token do Better Auth é que autoriza).
import { Moldura } from "../../../components/cliente/Moldura.jsx";
import { NovaSenha } from "../../../components/cliente/FormulariosSenha.jsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Criar nova senha · Let's Touch Base.", robots: { index: false } };

export default async function RedefinirSenha({ searchParams }) {
  const { token, error } = await searchParams;
  const valido = typeof token === "string" && /^[A-Za-z0-9_-]{8,200}$/.test(token) && !error;
  return (
    <Moldura>
      <h1 className="font-ltb-titulo text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">Criar nova senha</h1>
      {valido ? (
        <NovaSenha token={token} />
      ) : (
        <p className="mt-3 text-slate-300">
          Este link expirou ou já foi usado.{" "}
          <a href="/esqueci-senha" className="font-semibold text-ltb-blue-soft underline underline-offset-4">Peça um novo link</a>.
        </p>
      )}
    </Moldura>
  );
}
