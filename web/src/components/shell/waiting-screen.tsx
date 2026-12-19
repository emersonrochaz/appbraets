import { signOut } from "@/app/(auth)/actions";
import { Avatar, buttonClass } from "@/components/ui";
import type { MyProfile } from "@/lib/types";

/**
 * Lista de Espera: só esta tela, sem Social nem chat. O ProfileWatcher do layout confere o
 * cargo a cada 15 s; quando a staff aceita (como membro ou Aliado), o app abre sozinho.
 */
export function WaitingScreen({ profile }: { profile: MyProfile }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-6 pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
      <div className="flex flex-col items-center gap-3 text-center">
        <Avatar name={profile.nickname} url={profile.avatar_url} role={profile.role} size={88} />
        <div className="flex flex-col gap-0.5">
          <strong className="text-lg">{profile.nickname}</strong>
          <span className="text-sm text-texto-2">TAG {profile.game_tag}</span>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl bg-uva-clara p-5">
        <h1 className="font-display text-[28px] leading-tight">Você está na Lista de Espera</h1>
        <p className="text-texto-2">
          Seu cadastro chegou para a administração da Família Braets. Assim que liberarem seu acesso, como membro da Família ou
          como Aliado, o app abre aqui mesmo, sem precisar sair.
        </p>
        <p className="text-sm text-texto-3">Enquanto isso, a parte social e o chat ficam fechados.</p>
      </div>
      <form action={signOut}>
        <button type="submit" className={buttonClass("link", "lg", "w-full")}>
          Sair
        </button>
      </form>
    </main>
  );
}
