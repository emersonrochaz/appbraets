import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/ui";
import { getProfile, homeFor } from "@/lib/session";
import { reactivate, signOut } from "../(auth)/actions";

export const metadata: Metadata = { title: "Reativar perfil" };

export default async function ReativarPage() {
  const profile = await getProfile();
  if (!profile) redirect("/entrar");
  if (profile.is_active) redirect(homeFor(profile));

  if (profile.deleted) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-5 px-5 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
        <h1 className="font-display text-[32px]">Esta conta foi excluída</h1>
        <p className="text-texto-2">A staff da Família Braets excluiu esta conta. Se acha que foi engano, fale com o Líder.</p>
        <form action={signOut}>
          <button type="submit" className={buttonClass("primario", "lg", "w-full")}>
            Sair
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-5 px-5 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
      <h1 className="font-display text-[32px]">Seu perfil está desativado</h1>
      <p className="text-texto-2">Ao reativar, você volta com o mesmo cargo, pontos, equipe e histórico.</p>
      <form action={async () => { "use server"; await reactivate(); }}>
        <button type="submit" className={buttonClass("primario", "lg", "w-full")}>
          Reativar meu perfil
        </button>
      </form>
      <form action={signOut}>
        <button type="submit" className={buttonClass("link", "lg", "w-full")}>
          Sair
        </button>
      </form>
    </main>
  );
}
