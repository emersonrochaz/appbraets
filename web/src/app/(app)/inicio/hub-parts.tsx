import type { LeagueHome } from "@/lib/blackjack/league";
import Link from "next/link";
import type { ReactNode } from "react";
import type { HubSummary } from "./hub-client";

export function Wallet({ label, value, href, hint, warn }: { label: string; value: number | string; href?: string; hint?: string; warn?: boolean }) {
  const body = (
    <>
      <span className="text-[11px] font-bold uppercase tracking-wide text-texto-3">{label}</span>
      <span className={`font-display text-2xl leading-tight tabular ${label === "Pontos" ? "text-sol" : warn ? "text-coral" : "text-texto"}`}>{value}</span>
      {hint ? <span className="truncate text-[11px] text-texto-3">{hint}</span> : null}
    </>
  );
  const cls = "flex min-h-16 min-w-0 flex-col justify-center rounded-2xl bg-noite/50 px-2.5 py-2 text-texto! no-underline";
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function FamilyStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col rounded-2xl bg-uva px-2 py-3">
      <span className="font-display text-3xl leading-none text-texto tabular">{value}</span>
      <span className="mt-1 text-xs text-texto-2">{label}</span>
    </div>
  );
}

const SHORTCUTS: { href: string; label: string; icon: ReactNode }[] = [
  { href: "/eventos/blackjack", label: "BlackJack", icon: "🃏" },
  { href: "/box", label: "BOX · Mapa", icon: "📦" },
  { href: "/social/presentes", label: "Presentes", icon: "🎁" },
  { href: "/inicio/ranking", label: "Ranking", icon: "🏆" },
  { href: "/mural", label: "Agenda", icon: "📅" },
  { href: "/social/amigos/eu", label: "Amigos", icon: "🤝" },
  { href: "/inicio/carteira", label: "Carteira", icon: "💰" },
  { href: "/eventos", label: "Eventos", icon: "🎟️" },
];

export function Shortcuts() {
  return (
    <nav aria-label="Atalhos" className="grid grid-cols-4 gap-2">
      {SHORTCUTS.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl bg-uva px-1 py-2 text-center text-xs font-bold text-texto! no-underline active:bg-uva-clara"
        >
          <span className="text-2xl leading-none" aria-hidden>
            {s.icon}
          </span>
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

const MISSIONS: { key: keyof HubSummary["missions"]; label: string; hint: string; href: string }[] = [
  { key: "checkin", label: "Fazer um check-in", hint: "Vale a partir do primeiro check-in do dia", href: "/inicio" },
  { key: "box", label: "Achar um box neste ciclo", hint: "Marque no mapa o box que você encontrou", href: "/box" },
  { key: "cycle_complete", label: "Família completar o ciclo", hint: "Os 20 boxes achados antes da virada", href: "/box" },
  { key: "social", label: "Interagir na Social", hint: "Publicar, comentar, curtir ou mandar presente", href: "/social" },
];

/** Missões do dia: o banco confere o que aconteceu de verdade. O desafio da Liga entra quando ela está aberta. */
export function Missions({ summary, league }: { summary: HubSummary; league?: LeagueHome | null }) {
  const items = [
    ...MISSIONS.map((m) => ({ key: m.key as string, label: m.label, hint: m.hint, href: m.href, ok: summary.missions[m.key] })),
    ...(league
      ? [
          {
            key: "league",
            label: "Desafio diário da Liga BlackJack",
            hint:
              league.season?.status === "ACTIVE" && league.me?.in_roster
                ? `Vale ${league.categories?.DAILY_CHALLENGE?.points ?? 10} pontos competitivos para a sua equipe`
                : "Grátis e sem aposta; vale como treino fora da temporada",
            href: "/eventos/blackjack/treino",
            ok: !!league.daily?.passed,
          },
        ]
      : []),
  ];
  const done = items.filter((m) => m.ok).length;
  return (
    <div className="flex flex-col gap-2 rounded-3xl bg-uva p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="text-texto-2">
          {done} de {items.length} concluídas
        </span>
        {done === items.length ? <span className="font-bold text-sol">Dia completo! 🏅</span> : null}
      </div>
      <ul className="flex flex-col">
        {items.map((m) => {
          const ok = m.ok;
          return (
            <li key={m.key}>
              <Link href={m.href} className="flex min-h-11 items-center gap-3 border-b border-uva-clara py-2 text-texto! no-underline last:border-0">
                <span
                  aria-hidden
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${ok ? "bg-sol text-tinta" : "border-2 border-borda"}`}
                >
                  {ok ? "✓" : ""}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={`font-bold ${ok ? "text-texto-2 line-through decoration-texto-3" : ""}`}>{m.label}</span>
                  <span className="text-xs text-texto-3">{m.hint}</span>
                </span>
                <span className="sr-only">{ok ? "concluída" : "pendente"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-texto-3">
        As missões não dão pontos na carteira.{league ? " O desafio da Liga soma pontos competitivos para a equipe, sem apostas." : ""}
      </p>
    </div>
  );
}
