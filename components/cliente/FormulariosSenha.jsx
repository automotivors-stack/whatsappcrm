"use client";

// "Esqueci a senha" e "Criar nova senha" da área do cliente (Better Auth + e-mail pelo Resend).

import { useId, useState } from "react";
import { authCliente, mensagemDeErro } from "../../lib/authCliente.js";
import { LIMITES } from "../../lib/cadastroCliente.js";
import { Aviso, CLASSE_BOTAO, CLASSE_CAMPO } from "./Moldura.jsx";

export function PedirLink() {
  const id = useId();
  const [email, setEmail] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(ev) {
    ev.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setAviso("Informe um e-mail válido.");
    setOcupado(true);
    setAviso("");
    const { error } = await authCliente.requestPasswordReset({ email: email.trim().toLowerCase(), redirectTo: "/redefinir-senha" });
    setOcupado(false);
    // Mesma resposta com ou sem conta para o e-mail: não revela quem é cliente.
    if (error && error.status === 429) return setAviso(mensagemDeErro(error));
    setEnviado(true);
  }

  if (enviado) {
    return (
      <Aviso tipo="ok">
        Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira a caixa de entrada e o
        spam. O link vale por 1 hora.
      </Aviso>
    );
  }
  return (
    <form onSubmit={enviar} noValidate className="mt-8 grid gap-5">
      <div>
        <label htmlFor={`${id}-email`} className="text-sm font-medium">E-mail da sua conta</label>
        <input id={`${id}-email`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={CLASSE_CAMPO} />
      </div>
      <Aviso>{aviso}</Aviso>
      <button type="submit" disabled={ocupado} className={CLASSE_BOTAO}>{ocupado ? "Enviando…" : "Enviar link"}</button>
    </form>
  );
}

export function NovaSenha({ token }) {
  const id = useId();
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(ev) {
    ev.preventDefault();
    if (senha.length < LIMITES.senhaMin) return setAviso(`A senha precisa de pelo menos ${LIMITES.senhaMin} caracteres.`);
    if (senha.length > LIMITES.senhaMax) return setAviso(`A senha pode ter até ${LIMITES.senhaMax} caracteres.`);
    if (senha !== confirmacao) return setAviso("As senhas não são iguais.");
    setOcupado(true);
    setAviso("");
    const { error } = await authCliente.resetPassword({ newPassword: senha, token });
    if (error) {
      setOcupado(false);
      return setAviso(error.code === "INVALID_TOKEN" ? "Este link expirou ou já foi usado. Peça um novo." : mensagemDeErro(error));
    }
    window.location.assign("/entrar?senha=redefinida");
  }

  return (
    <form onSubmit={enviar} noValidate className="mt-8 grid gap-5">
      <div>
        <label htmlFor={`${id}-senha`} className="text-sm font-medium">Nova senha</label>
        <input id={`${id}-senha`} type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Pelo menos 8 caracteres" className={CLASSE_CAMPO} />
      </div>
      <div>
        <label htmlFor={`${id}-conf`} className="text-sm font-medium">Confirme a nova senha</label>
        <input id={`${id}-conf`} type="password" autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} className={CLASSE_CAMPO} />
      </div>
      <Aviso>{aviso}</Aviso>
      <button type="submit" disabled={ocupado} className={CLASSE_BOTAO}>{ocupado ? "Salvando…" : "Salvar nova senha"}</button>
    </form>
  );
}
