import type { Rank } from "@/lib/blackjack/engine";

const SUITS = ["♠", "♥", "♦", "♣"] as const;

/** Carta de baralho desenhada em CSS (naipe só decorativo: no BlackJack só o valor importa). */
export function PlayingCard({ rank, i = 0, size = "md", hidden }: { rank?: Rank; i?: number; size?: "sm" | "md" | "lg"; hidden?: boolean }) {
  const suit = SUITS[i % 4];
  const red = suit === "♥" || suit === "♦";
  const dims = size === "lg" ? "h-24 w-[68px] text-2xl" : size === "sm" ? "h-12 w-9 text-sm" : "h-[76px] w-[54px] text-xl";
  if (hidden || !rank) {
    return (
      <span
        aria-hidden
        className={`${dims} inline-flex shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-borda bg-uva-clara/60 text-texto-3`}
      >
        ?
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={`Carta ${rank}`}
      className={`${dims} relative inline-flex shrink-0 flex-col items-center justify-center rounded-xl bg-[#fbf8ff] font-display font-bold shadow-[0_6px_16px_-6px_rgba(0,0,0,.6)] ring-1 ring-black/10 ${
        red ? "text-[#c2362c]" : "text-[#1a1033]"
      }`}
    >
      <span className="leading-none">{rank}</span>
      <span className="text-[0.7em] leading-none">{suit}</span>
    </span>
  );
}
