import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, ShieldIcon } from "@/components/ui";
import { getProfile } from "@/lib/session";

/** Cabeçalho: título da tela, escudo da Moderação (só com acesso, RN18) e foto que abre "Meu perfil". */
export async function TopBar({ title, children }: { title: ReactNode; children?: ReactNode }) {
  const profile = await getProfile();
  return (
    <header className="flex items-center justify-between gap-3">
      <h1 className="min-w-0 truncate font-display text-[32px] leading-tight">{title}</h1>
      <div className="flex shrink-0 items-center gap-2">
        {children}
        {profile?.server_mod_access ? (
          <Link
            href="/moderacao"
            aria-label="Moderação Servidor (Moderador SC)"
            className="flex size-11 items-center justify-center rounded-full bg-uva text-mar"
          >
            <ShieldIcon />
          </Link>
        ) : null}
        {profile ? (
          <Link href="/social/eu" aria-label="Meu perfil" className="rounded-full">
            <Avatar name={profile.nickname} url={profile.avatar_url} role={profile.role} size={44} />
          </Link>
        ) : null}
      </div>
    </header>
  );
}
