import type { CSSProperties } from "react";
import { isRarity, RARITY_COLOR, RARITY_LABEL, type GiftRarity } from "@/lib/gifts";

/** Arte do presente com a moldura e o efeito da raridade (o efeito é CSS, separado da arte). */
export function GiftArt({
  src,
  emoji,
  name,
  rarity,
  size = 96,
  enter,
  effects = true,
  className = "",
}: {
  src: string | null | undefined;
  emoji?: string | null;
  name: string;
  rarity: string | null | undefined;
  size?: number | "full";
  enter?: boolean;
  effects?: boolean;
  className?: string;
}) {
  const r: GiftRarity | null = isRarity(rarity) ? rarity : null;
  const style: CSSProperties & Record<"--rar", string> = {
    "--rar": r ? RARITY_COLOR[r] : "#9CA3AF",
    ...(size === "full" ? { width: "100%", aspectRatio: "1" } : { width: size, height: size }),
  };
  return (
    <span
      className={`gift-art flex shrink-0 items-center justify-center ${r && effects ? `gift-fx-${r}` : ""} ${enter ? "gift-enter" : ""} ${className}`}
      style={style}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} loading="lazy" decoding="async" draggable={false} />
      ) : (
        <span className="relative z-[1] text-4xl" role="img" aria-label={name}>
          {emoji ?? "🎁"}
        </span>
      )}
    </span>
  );
}

export function RarityTag({ rarity }: { rarity: string | null | undefined }) {
  if (!isRarity(rarity)) return null;
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold leading-none"
      style={{ color: RARITY_COLOR[rarity], background: `${RARITY_COLOR[rarity]}22` }}
    >
      {RARITY_LABEL[rarity]}
    </span>
  );
}
