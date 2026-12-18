import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/session";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Entrar" };

export default async function EntrarPage() {
  const profile = await getProfile();
  if (profile) redirect(homeFor(profile));
  return (
    <>
      <header className="mt-6 flex flex-col gap-2">
        <h1 className="font-display text-[76px] leading-none text-sol">Braets</h1>
        <p className="text-lg text-texto-2">Eventos, mapa dos boxes e a Família Braets, num lugar só.</p>
      </header>
      <SignInForm />
      <div className="mt-auto flex flex-col gap-1 text-center">
        <p>
          Ainda não tem conta? <Link href="/cadastro">Criar conta</Link>
        </p>
        <p className="text-sm text-texto-3">Quem chega entra na Lista de Espera até o Líder liberar.</p>
      </div>
    </>
  );
}
