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
        {profile ? (
          <Link
            href="/social/notificacoes"
            aria-label={profile.unread_notifications ? `Notificações: ${profile.unread_notifications} novas` : "Notificações"}
            className="relative flex size-11 items-center justify-center rounded-full bg-uva text-texto-2"
          >
            <BellIcon />
            {profile.unread_notifications ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-coral px-1 text-[11px] font-bold text-white">
                {profile.unread_notifications > 99 ? "99+" : profile.unread_notifications}
              </span>
            ) : null}
          </Link>
        ) : null}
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

function BellIcon() {
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  );
}
