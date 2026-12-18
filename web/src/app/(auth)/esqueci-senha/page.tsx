import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default function EsqueciSenhaPage() {
  return (
    <>
      <Link href="/entrar" className="text-sm">
        ← Voltar
      </Link>
      <h1 className="font-display text-[32px]">Esqueci minha senha</h1>
      <p className="text-texto-2">Mandamos um link para o seu e-mail. Nele você escolhe a senha nova.</p>
      <ForgotForm />
    </>
  );
}
