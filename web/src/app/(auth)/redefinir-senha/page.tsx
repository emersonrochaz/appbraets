import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { buttonClass } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { ResetForm } from "../forms";

export const metadata: Metadata = { title: "Redefinir senha" };

export default async function RedefinirSenhaPage() {
  const jar = await cookies();
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const valid = Boolean(jar.get("braets_recovery") && data.user);

  if (!valid) {
    return (
      <>
        <h1 className="font-display text-[32px]">Este link não vale mais</h1>
        <p className="text-texto-2">O link de redefinição vale uma vez só e por 1 hora.</p>
        <Link href="/esqueci-senha" className={buttonClass()}>
          Pedir um link novo
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="font-display text-[32px]">Redefinir senha</h1>
      <p className="text-texto-2">Confirme seu nome de usuário e e-mail e escolha a senha nova.</p>
      <ResetForm />
    </>
  );
}
