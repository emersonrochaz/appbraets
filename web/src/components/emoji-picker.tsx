"use client";
import { useEffect, useMemo, useState } from "react";

type Emoji = { unicode: string; label: string; tags?: string[]; group?: number; order?: number };

const GROUPS: { id: number; icon: string; label: string }[] = [
  { id: 0, icon: "😀", label: "Carinhas" },
  { id: 1, icon: "👋", label: "Pessoas" },
  { id: 3, icon: "🐶", label: "Animais e natureza" },
  { id: 4, icon: "🍔", label: "Comidas" },
  { id: 5, icon: "✈️", label: "Viagens e lugares" },
  { id: 6, icon: "⚽", label: "Atividades" },
  { id: 7, icon: "💡", label: "Objetos" },
  { id: 8, icon: "❤️", label: "Símbolos" },
  { id: 9, icon: "🏳️", label: "Bandeiras" },
];

const RECENT_KEY = "braets:emojis-recentes";
let cache: Emoji[] | null = null;

/** Lista de emojis com nomes em português (emojibase, MIT). Carrega só quando o seletor abre. */
async function loadEmojis() {
  if (cache) return cache;
  const mod = await import("emojibase-data/pt/compact.json");
  const list = (mod.default as Emoji[]).filter((e) => e.group !== undefined && e.group !== 2);
  cache = list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return cache;
}

export function recentEmojis(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function rememberEmoji(e: string) {
  try {
    const next = [e, ...recentEmojis().filter((x) => x !== e)].slice(0, 32);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Sem armazenamento local (aba anônima): só não guarda os recentes.
  }
}

/** Seletor de emojis: recentes, categorias e busca (ex.: "risada", "coração", "kkk"). */
export function EmojiPicker({ onPick, className }: { onPick: (emoji: string) => void; className?: string }) {
  const [all, setAll] = useState<Emoji[] | null>(cache);
  const [recent, setRecent] = useState<string[]>(() => (typeof window === "undefined" ? [] : recentEmojis()));
  const [group, setGroup] = useState<number | "recent">(() => (typeof window !== "undefined" && recentEmojis().length ? "recent" : 0));
  const [q, setQ] = useState("");

  useEffect(() => {
    if (all) return;
    let alive = true;
    void loadEmojis().then((l) => alive && setAll(l));
    return () => {
      alive = false;
    };
  }, [all]);

  const shown = useMemo(() => {
    if (!all) return [];
    const term = q.trim().toLowerCase();
    if (term) {
      return all.filter((e) => e.label.toLowerCase().includes(term) || e.tags?.some((t) => t.toLowerCase().includes(term))).slice(0, 120);
    }
    if (group === "recent") return recent.map((u) => ({ unicode: u, label: u }));
    return all.filter((e) => e.group === group);
  }, [all, q, group, recent]);

  const pick = (u: string) => {
    rememberEmoji(u);
    setRecent(recentEmojis());
    onPick(u);
  };

  return (
    <div className={`flex flex-col gap-2 ${className ?? ""}`}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar emoji"
        aria-label="Buscar emoji"
        className="h-10 rounded-xl border border-borda bg-uva-clara px-3 text-sm text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
      />
      {!q ? (
        <div role="tablist" aria-label="Categorias de emoji" className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
          <button
            type="button"
            role="tab"
            aria-selected={group === "recent"}
            aria-label="Recentes"
            onClick={() => setGroup("recent")}
            className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-lg ${group === "recent" ? "bg-roxo" : ""}`}
          >
            🕘
          </button>
          {GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={group === g.id}
              aria-label={g.label}
              onClick={() => setGroup(g.id)}
              className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-lg ${group === g.id ? "bg-roxo" : ""}`}
            >
              {g.icon}
            </button>
          ))}
        </div>
      ) : null}
      <div className="h-56 overflow-y-auto overscroll-contain">
        {!all ? (
          <p className="py-8 text-center text-sm text-texto-3">Carregando emojis…</p>
        ) : shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-texto-3">{q ? "Nenhum emoji com esse nome." : "Os emojis que você usar aparecem aqui."}</p>
        ) : (
          <ul className="grid grid-cols-8 gap-0.5">
            {shown.map((e) => (
              <li key={e.unicode}>
                <button
                  type="button"
                  onClick={() => pick(e.unicode)}
                  aria-label={e.label}
                  title={e.label}
                  className="flex aspect-square w-full items-center justify-center rounded-lg text-2xl active:bg-uva-clara"
                >
                  {e.unicode}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
