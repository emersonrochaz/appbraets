import { Suspense, type ReactNode } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { TopBar } from "@/components/shell/top-bar";
import { ScBadge } from "@/components/ui";
import { requireModAccess } from "@/lib/session";
import { TIER_LABEL } from "@/lib/types";
import { ModTabs } from "./mod-tabs";

/** Moderação Servidor (RN18): só com acesso dado pelo Líder. */
export default function ModeracaoLayout({ children }: LayoutProps<"/moderacao">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Guarded>{children}</Guarded>
    </Suspense>
  );
}

async function Guarded({ children }: { children: ReactNode }) {
  const profile = await requireModAccess();
  return (
    <>
      <TopBar
        title={
          <span className="flex items-center gap-2">
            Moderação
            <span className="font-sans">
              <ScBadge tier={profile.server_mod_tier ? TIER_LABEL[profile.server_mod_tier] : null} />
            </span>
          </span>
        }
      />
      <ModTabs />
      <p className="rounded-xl bg-sol/15 px-3 py-2 text-sm font-semibold text-sol">Isto não age no Discord. A decisão é sua.</p>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </>
  );
}
