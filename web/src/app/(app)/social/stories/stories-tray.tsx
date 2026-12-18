import Link from "next/link";
import { Avatar } from "@/components/ui";
import type { MyProfile, StoryTrayItem } from "@/lib/types";

/** Bolinhas no topo do feed: o meu story primeiro (ou "+" para criar), depois quem tem story novo. */
export function StoriesTray({ me, tray }: { me: MyProfile; tray: StoryTrayItem[] }) {
  const mine = tray.find((t) => t.is_me);
  const others = tray.filter((t) => !t.is_me);
  return (
    <nav aria-label="Stories" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex gap-3">
        <li className="relative flex w-[68px] shrink-0 flex-col items-center gap-1">
          <Link href={mine ? "/social/stories/eu" : "/social/stories/novo"} className="rounded-full no-underline" aria-label={mine ? "Ver meu story" : "Criar story"}>
            <Ring active={!!mine} seen={false}>
              <Avatar name={me.nickname} url={me.avatar_url} size={44} />
            </Ring>
          </Link>
          <Link
            href="/social/stories/novo"
            aria-label="Novo story"
            className="absolute left-[44px] top-[40px] flex size-6 items-center justify-center rounded-full border-2 border-noite bg-roxo text-sm font-bold text-white no-underline"
          >
            +
          </Link>
          <span className="w-full truncate text-center text-xs text-texto-2">Seu story</span>
        </li>
        {others.map((t) => (
          <li key={t.user_id} className="flex w-[68px] shrink-0 flex-col items-center gap-1">
            <Link href={`/social/stories/${t.username}`} className="rounded-full no-underline" aria-label={`Story de ${t.nickname}`}>
              <Ring active seen={!t.has_unseen}>
                <Avatar name={t.nickname} url={t.avatar_url} size={44} />
              </Ring>
            </Link>
            <span className="w-full truncate text-center text-xs text-texto-2">{t.nickname}</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Anel em volta da foto: colorido = story novo; cinza = já visto. */
export function Ring({ active, seen, children, size = 60 }: { active: boolean; seen: boolean; children: React.ReactNode; size?: number }) {
  return (
    <span
      className="flex items-center justify-center rounded-full p-[3px]"
      style={{
        width: size,
        height: size,
        background: !active ? "transparent" : seen ? "#6B5F92" : "conic-gradient(from 210deg, #FFC83D, #FF7A6B, #B794FF, #2CD3C4, #FFC83D)",
      }}
    >
      <span className="flex size-full items-center justify-center rounded-full bg-noite">{children}</span>
    </span>
  );
}
