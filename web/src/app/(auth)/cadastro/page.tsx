import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Criar conta" };

export default function CadastroPage() {
  return (
    <>
      <Link href="/entrar" className="text-sm">
        ← Voltar
      </Link>
      <h1 className="font-display text-[32px]">Criar conta</h1>
      <SignUpForm />
    </>
  );
}
