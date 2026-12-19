import type { ReactNode } from "react";

/** Máximo de integrantes por equipe BlackJack (o banco confere o mesmo: blackjack_team_limit()). */
export const BLACKJACK_TEAM_LIMIT = 4;

/**
 * Submódulos da Central de Eventos (Eventos 2.0). Um evento novo no futuro entra aqui: aparece
 * sozinho na Central, no menu de segurar o botão Eventos e nas abas dos eventos.
 */
export type EventModule = {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  /** Rotas que contam como "dentro" deste evento (para destacar a aba). */
  match: (path: string) => boolean;
  icon: ReactNode;
};

const svg = (d: ReactNode, size = 22) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

export const ICON_EVENTS = svg(
  <>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <path d="M8 14h2M14 14h2M8 17.5h2" />
  </>,
);

export const ICON_BOX = svg(
  <>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
  </>,
);

export const ICON_BLACKJACK = svg(
  <>
    <rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-8 8.5 12.5)" />
    <rect x="10" y="4" width="11" height="15" rx="2" transform="rotate(8 15.5 11.5)" />
    <path d="M15.5 9.5l1.6 2.2-1.6 2.2-1.6-2.2z" />
  </>,
);

export const EVENT_MODULES: EventModule[] = [
  {
    id: "box",
    title: "BOX",
    subtitle: "Mapa, 20 boxes e ciclo",
    href: "/box",
    match: (p) => p.startsWith("/box"),
    icon: ICON_BOX,
  },
  {
    id: "blackjack",
    title: "BlackJack",
    subtitle: "Liga, desafios, assistente e equipes",
    href: "/eventos/blackjack",
    match: (p) => p.startsWith("/eventos/blackjack"),
    icon: ICON_BLACKJACK,
  },
];

/** Rotas que deixam o botão Eventos destacado na barra inferior. */
export const isEventsPath = (p: string) => p.startsWith("/eventos") || EVENT_MODULES.some((m) => m.match(p));
