import Link from "next/link";

const ITEMS = [
  { id: "equipe", href: "/eventos/blackjack", label: "Equipe", icon: "🤝" },
  { id: "liga", href: "/eventos/blackjack/liga", label: "Liga", icon: "🏆" },
  { id: "treino", href: "/eventos/blackjack/treino", label: "Desafios", icon: "🎯" },
  { id: "assistente", href: "/eventos/blackjack/assistente", label: "Assistente", icon: "🃏" },
  { id: "estatisticas", href: "/eventos/blackjack/estatisticas", label: "Estatísticas", icon: "📊" },
  { id: "conquistas", href: "/eventos/blackjack/conquistas", label: "Conquistas", icon: "🏅" },
] as const;

/** Áreas do BlackJack (Liga). Só a equipe aparece enquanto a Liga está desligada para os membros. */
export function BjNav({ active, league, admin }: { active: string; league: boolean; admin?: boolean }) {
  const items = [...(league ? ITEMS : ITEMS.slice(0, 1)), ...(admin ? [{ id: "admin", href: "/eventos/blackjack/admin", label: "Admin", icon: "🛡️" }] : [])];
  if (items.length < 2) return null;
  return (
    <nav aria-label="Áreas do BlackJack" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex w-max gap-2">
        {items.map((it) => (
          <li key={it.id}>
            <Link
              href={it.href}
              aria-current={active === it.id ? "page" : undefined}
              className={`flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold no-underline ${
                active === it.id ? "bg-sol text-tinta!" : "bg-uva text-texto-2!"
              }`}
            >
              <span aria-hidden>{it.icon}</span>
              {it.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Aviso para a administração enquanto a Liga está desligada para os membros. */
export function PreviewBanner({ enabled }: { enabled: boolean }) {
  if (enabled) return null;
  return (
    <p className="rounded-xl bg-sol/15 px-3 py-2 text-sm text-sol">
      Prévia: a Liga está desligada e só a administração vê estas telas. Ligue em Admin quando estiver tudo pronto.
    </p>
  );
}
