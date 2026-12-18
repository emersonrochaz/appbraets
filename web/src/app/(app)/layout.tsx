import { Suspense, type ReactNode } from "react";
import { BottomNav } from "@/components/shell/bottom-nav";
import { isStaffProfile } from "@/lib/types";
import { NoticeFromUrl } from "@/components/shell/notice-from-url";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ProfileWatcher } from "@/components/shell/profile-watcher";
import { ToastProvider } from "@/components/overlay";
import { Splash } from "@/components/splash";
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

  return (
    <>
      <ProfileWatcher watchKey={watchKey} />
      <Suspense>
        <NoticeFromUrl />
      </Suspense>
      {profile.role === "WAITLIST" ? (
        <p className="sticky top-0 z-30 bg-uva-clara pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-2.5 pt-[calc(env(safe-area-inset-top)+0.625rem)] text-sm text-texto">
          Você está na Lista de Espera. Por enquanto dá para usar a parte social; o Líder decide quando você entra na Família Braets.
        </p>
      ) : null}
      {/* Áreas seguras do iPhone: ilha dinâmica/notch em cima, barra de gestos embaixo. */}
      <main
        className={`mx-auto flex w-full max-w-[480px] flex-col gap-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(env(safe-area-inset-bottom)+7rem)] ${
          profile.role === "WAITLIST" ? "pt-6" : "pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        }`}
      >
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </main>
      <BottomNav role={profile.role} staff={isStaffProfile(profile)} />
    </>
  );
}
