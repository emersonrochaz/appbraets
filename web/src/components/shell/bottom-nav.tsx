"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ICON_EVENTS, isEventsPath } from "@/lib/event-modules";
import { isMemberRole, type Role } from "@/lib/types";
import { useUnreadChats } from "@/lib/unread";
import { EventsMenu, useEventsLongPress } from "./events-menu";

type Item = { href: string; label: string; icon: ReactNode; match: (p: string) => boolean; badge?: number; events?: boolean };

const ic = (d: ReactNode) => (
  <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

const HOME = ic(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />);
const MURAL = ic(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h8M8 17h5" /></>);
const SOCIAL = ic(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.7-3.6 3.3-6 6.5-6s5.8 2.4 6.5 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .8 3.2 2.8 3.5 6" /></>);
const ADMIN = ic(<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />);
const CHAT = ic(<path d="M4 5h16v11H9l-5 4z" />);
const CAKE = ic(<><path d="M4 21h16v-8H4z" /><path d="M4 16c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 13V9M12 6a1.5 1.5 0 0 0 0-3" /></>);
const ME = ic(<><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.5 4-7 8-7s7.2 2.5 8 7" /></>);

export function BottomNav({ role, staff }: { role: Role; staff: boolean }) {
  const pathname = usePathname();
  const unread = useUnreadChats();
  const events = useEventsLongPress();
  const social = (p: string) => p.startsWith("/social");
  // Conversa aberta é imersiva (Chat 2.0 RF-01): sem barra inferior.
  if (pathname.startsWith("/social/chat/c/")) return null;

  const items: Item[] =
    // Aliado: só a Social, com as abas dela na barra inferior.
    !isMemberRole(role)
      ? [
          { href: "/social", label: "Feed", icon: SOCIAL, match: (p) => p === "/social" || ["/social/perfil", "/social/membros", "/social/post", "/social/publicar", "/social/amigos"].some((x) => p.startsWith(x)) },
          { href: "/social/chat", label: "Chat", icon: CHAT, match: (p) => p.startsWith("/social/chat"), badge: unread },
          { href: "/social/aniversarios", label: "Aniversários", icon: CAKE, match: (p) => p.startsWith("/social/aniversarios") },
          { href: "/social/eu", label: "Meu perfil", icon: ME, match: (p) => p.startsWith("/social/eu") },
        ]
      : [
          { href: "/inicio", label: "Início", icon: HOME, match: (p) => p.startsWith("/inicio") },
          { href: "/mural", label: "Mural", icon: MURAL, match: (p) => p.startsWith("/mural") },
          // Eventos 2.0: toque abre a Central; segurar abre o menu com BOX e BlackJack.
          { href: "/eventos", label: "Eventos", icon: ICON_EVENTS, match: isEventsPath, events: true },
          { href: "/social", label: "Social", icon: SOCIAL, match: social, badge: unread },
          ...(staff ? [{ href: "/admin", label: "Admin", icon: ADMIN, match: (p: string) => p.startsWith("/admin") }] : []),
        ];

  return (
    <nav
      aria-label="Navegação principal"
      // A barra encosta na borda de baixo; o espaço da barra de gestos do iPhone entra como
      // padding. O <html> tem a mesma cor da barra (globals.css) e o ViewportFix corrige a
      // altura que o iPhone às vezes calcula errado ao abrir o app.
      className="fixed inset-x-0 bottom-0 z-40 bg-uva pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <ul className="mx-auto flex h-16 max-w-[480px] items-center justify-around px-2 sm:h-20">
        {items.map((it) => {
          const active = it.match(pathname);
          return (
            <li key={it.href} className="flex-1">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                {...(it.events ? events.bind : {})}
                className={`flex flex-col items-center gap-1 text-xs no-underline ${active ? "font-bold text-texto!" : "text-texto-2!"} ${it.events ? "select-none [-webkit-touch-callout:none]" : ""}`}
              >
                <span className={`relative flex h-8 w-14 items-center justify-center rounded-full ${active ? "bg-roxo text-white" : ""}`}>
                  {it.icon}
                  {it.badge ? (
                    <span aria-label={`${it.badge} conversas não lidas`} className="absolute -right-0.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-mar px-1 text-[10px] font-bold text-mar-tinta">
                      {it.badge > 99 ? "99+" : it.badge}
                    </span>
                  ) : null}
                </span>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <EventsMenu state={events} />
    </nav>
  );
}
