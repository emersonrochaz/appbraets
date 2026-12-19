import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Empty, SectionTitle } from "@/components/ui";
import { BADGES, type Badge } from "@/lib/blackjack/league";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";
import { EventTabs } from "../../event-tabs";
import { BjNav, PreviewBanner } from "../bj-nav";
import { loadLeague } from "../league-data";

export const metadata: Metadata = { title: "Conquistas BlackJack" };

type Hall = {
  seasons: { id: string; name: string; ends_at: string; champion: string | null; mvp: string | null; mvp_username: string | null }[];
  legends: { username: string; nickname: string; avatar_url: string | null; role: Role; titles: number }[];
};

/** Conquistas (sem valor monetário, nunca vendidas na loja) e Hall da Fama das temporadas. */
export default async function ConquistasPage() {
  await requireMember();
  const league = await loadLeague();
  if (!league.visible) redirect("/eventos/blackjack");
  const supabase = await createClient();
  const [{ data: b }, { data: h }] = await Promise.all([supabase.rpc("league_badges"), supabase.rpc("league_hall")]);
  const mine = (b ?? []) as Badge[];
  const hall = (h ?? { seasons: [], legends: [] }) as Hall;
  const count = (code: string) => mine.filter((x) => x.code === code).length;

  return (
    <>
      <TopBar title="Conquistas" />
      <EventTabs active="blackjack" />
      <BjNav active="conquistas" league admin={league.is_admin} />
      <PreviewBanner enabled={league.enabled} />

      <ul className="grid grid-cols-2 gap-2">
        {Object.entries(BADGES).map(([code, info]) => {
          const n = count(code);
          return (
            <li
              key={code}
              className={`flex flex-col items-center gap-1 rounded-3xl p-4 text-center ${n ? "bg-gradient-to-b from-sol/25 to-uva ring-1 ring-sol/40" : "bg-uva opacity-70"}`}
            >
              <span aria-hidden className={`text-4xl ${n ? "" : "grayscale"}`}>
                {info.icon}
              </span>
              <strong className={n ? "text-sol" : ""}>{info.name}</strong>
              <span className="text-xs text-texto-3">{info.how}</span>
              <span className="text-xs font-bold">{n ? (n > 1 ? `${n}× conquistada` : "Conquistada") : "Bloqueada"}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-texto-3">
        Conquistas não têm valor em pontos e nunca são vendidas na loja. Título de campeão e de MVP ficam em destaque por alguns dias; o
        histórico é permanente.
      </p>

      <SectionTitle>🏛️ Hall da Fama</SectionTitle>
      {hall.legends.length ? (
        <ul className="flex flex-col gap-2">
          {hall.legends.map((l) => (
            <li key={l.username}>
              <Link href={`/social/perfil/${l.username}`} className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-sol/20 to-uva p-3 text-texto! no-underline">
                <Avatar name={l.nickname} url={l.avatar_url} role={l.role} size={40} />
                <strong className="flex-1">{l.nickname}</strong>
                <span className="text-sm text-sol">👑 × {l.titles}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {hall.seasons.length ? (
        <ol className="flex flex-col rounded-2xl bg-uva px-4">
          {hall.seasons.map((s) => (
            <li key={s.id} className="flex flex-col border-b border-uva-clara py-3 last:border-0">
              <Link href={`/eventos/blackjack/liga?t=${s.id}`} className="font-bold">
                {s.name}
              </Link>
              <span className="text-sm text-texto-2">
                👑 {s.champion ?? "sem campeã"} · 💎 {s.mvp ?? "sem MVP"}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>O Hall da Fama começa quando a primeira temporada for encerrada.</Empty>
      )}
    </>
  );
}
