"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Role } from "@/lib/types";

type Item = { href: string; label: string; icon: ReactNode; match: (p: string) => boolean };

const ic = (d: ReactNode) => (
  <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

const HOME = ic(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />);
const MURAL = ic(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h8M8 17h5" /></>);
const BOX = ic(<><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></>);
const SOCIAL = ic(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.7-3.6 3.3-6 6.5-6s5.8 2.4 6.5 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .8 3.2 2.8 3.5 6" /></>);
const ADMIN = ic(<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />);
const CHAT = ic(<path d="M4 5h16v11H9l-5 4z" />);
const CAKE = ic(<><path d="M4 21h16v-8H4z" /><path d="M4 16c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 13V9M12 6a1.5 1.5 0 0 0 0-3" /></>);
const ME = ic(<><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.5 4-7 8-7s7.2 2.5 8 7" /></>);

export function BottomNav({ role, staff }: { role: Role; staff: boolean }) {
  const pathname = usePathname();
  const social = (p: string) => p.startsWith("/social");

  const items: Item[] =
    role === "WAITLIST"
      ? [
          { href: "/social", label: "Perfis", icon: SOCIAL, match: (p) => p === "/social" || (p.startsWith("/social/perfil") && !p.endsWith("/eu")) },
          { href: "/social/chat", label: "Chat", icon: CHAT, match: (p) => p.startsWith("/social/chat") },
          { href: "/social/aniversarios", label: "Aniversários", icon: CAKE, match: (p) => p.startsWith("/social/aniversarios") },
          { href: "/social/eu", label: "Meu perfil", icon: ME, match: (p) => p.startsWith("/social/eu") },
        ]
      : [
          { href: "/inicio", label: "Início", icon: HOME, match: (p) => p.startsWith("/inicio") },
          { href: "/mural", label: "Mural", icon: MURAL, match: (p) => p.startsWith("/mural") },
          { href: "/box", label: "BOX", icon: BOX, match: (p) => p.startsWith("/box") },
          { href: "/social", label: "Social", icon: SOCIAL, match: social },
          ...(staff ? [{ href: "/admin", label: "Admin", icon: ADMIN, match: (p: string) => p.startsWith("/admin") }] : []),
        ];

  return (
    <nav
      aria-label="Navegação principal"
      // A barra encosta na borda de baixo em qualquer aparelho. Em alguns iPhones (app na tela
      // de início) o "bottom: 0" fica acima da borda real; o ::after estende o fundo até lá,
      // para não aparecer uma faixa vazia embaixo dos ícones.
      className="fixed inset-x-0 bottom-0 z-40 bg-uva pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-40 after:bg-uva"
    >
      <ul className="mx-auto flex h-16 max-w-[480px] items-center justify-around px-2 sm:h-20">
        {items.map((it) => {
          const active = it.match(pathname);
          return (
            <li key={it.href} className="flex-1">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 text-xs no-underline ${active ? "font-bold text-texto" : "text-texto-2"}`}
              >
                <span className={`flex h-8 w-14 items-center justify-center rounded-full ${active ? "bg-roxo text-white" : ""}`}>
                  {it.icon}
                </span>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
