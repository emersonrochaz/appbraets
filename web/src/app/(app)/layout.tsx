import { Suspense, type ReactNode } from "react";
import { BottomNav } from "@/components/shell/bottom-nav";
import { isMemberRole, isStaffProfile } from "@/lib/types";
import { ChatFab } from "@/components/shell/chat-fab";
import { NoticeFromUrl } from "@/components/shell/notice-from-url";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ProfileWatcher } from "@/components/shell/profile-watcher";
import { ToastProvider } from "@/components/overlay";
import { Splash } from "@/components/splash";
import { WaitingScreen } from "@/components/shell/waiting-screen";
import { requireProfile } from "@/lib/session";

// Toda tela depende de quem está logado: a navegação espera os dados (com esqueleto), não é instantânea.
export const instant = false;

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <Suspense fallback={<Splash />}>
        <Shell>{children}</Shell>
      </Suspense>
    </ToastProvider>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const profile = await requireProfile();
  const watchKey = [profile.role, profile.is_active, profile.server_mod_access, profile.server_mod_tier].join("|");

  // Lista de Espera: só a tela de espera, em qualquer endereço (as telas nem chegam a carregar).
  if (profile.role === "WAITLIST") {
    return (
      <>
        <ProfileWatcher watchKey={watchKey} />
        <WaitingScreen profile={profile} />
      </>
    );
  }

  return (
    <>
      <ProfileWatcher watchKey={watchKey} />
      <Suspense>
        <NoticeFromUrl />
      </Suspense>
      {/* Áreas seguras do iPhone: ilha dinâmica/notch em cima, barra de gestos embaixo. */}
      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(env(safe-area-inset-bottom)+10rem)] pt-[calc(env(safe-area-inset-top)+1.5rem)]">
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </main>
      {/* Aliado já tem o Chat na barra inferior; para os membros o atalho flutuante substitui "Social → Chat". */}
      {isMemberRole(profile.role) ? <ChatFab /> : null}
      <BottomNav role={profile.role} staff={isStaffProfile(profile)} />
    </>
  );
}
