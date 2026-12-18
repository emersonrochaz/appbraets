import Link from "next/link";
import type { Highlight } from "@/lib/types";

/** Destaques no perfil: bolinhas com capa e título; no meu perfil, "+ Novo". */
export function HighlightsRow({ highlights, isMe }: { highlights: Highlight[]; isMe: boolean }) {
  if (!highlights.length && !isMe) return null;
  return (
    <nav aria-label="Destaques" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex gap-3">
        {isMe ? (
          <li className="flex w-[68px] shrink-0 flex-col items-center gap-1">
            <Link
              href="/social/destaques/novo"
              aria-label="Novo destaque"
              className="flex size-[60px] items-center justify-center rounded-full border-2 border-dashed border-borda text-2xl text-texto-3 no-underline"
            >
              +
            </Link>
            <span className="text-xs text-texto-2">Novo</span>
          </li>
        ) : null}
        {highlights.map((h) => (
          <li key={h.id} className="flex w-[68px] shrink-0 flex-col items-center gap-1">
            <Link href={`/social/destaques/${h.id}`} className="block size-[60px] overflow-hidden rounded-full border-2 border-uva-clara bg-uva no-underline">
              {h.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={h.cover_url} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center text-xl" aria-hidden>⭐</span>
              )}
            </Link>
            <span className="w-full truncate text-center text-xs text-texto-2">{h.title}</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
