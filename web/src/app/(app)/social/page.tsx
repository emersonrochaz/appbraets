import type { Metadata } from "next";
import Link from "next/link";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Panel } from "@/components/ui";
import { withMediaUrls } from "@/lib/posts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { isMemberRole, type Post, type PublicUser, type StoryTrayItem } from "@/lib/types";
import { FeedList, NewPostFab } from "./feed-list";
import { CheckinPanel } from "./social-client";
import { StoriesTray } from "./stories/stories-tray";

export const metadata: Metadata = { title: "Feed" };

/** Feed da Família: publicações de todos (ou só dos amigos), da mais nova para a mais antiga. */
export default async function FeedPage({ searchParams }: PageProps<"/social">) {
  const profile = await requireProfile();
  const { ver } = await searchParams;
  const scope = ver === "amigos" ? "FRIENDS" : "ALL";
  const supabase = await createClient();
  const [{ data: feed }, { data: birthdays }, { data: tray }] = await Promise.all([
    supabase.rpc("feed", { p_scope: scope, p_limit: 10 }),
    supabase.rpc("birthdays_this_month"),
    supabase.rpc("stories_tray"),
  ]);
  const posts = await withMediaUrls(supabase, (feed ?? []) as Post[]);
  const today = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric" }).format(new Date()));
  const todays = ((birthdays ?? []) as (PublicUser & { day: number })[]).filter((b) => b.day === today);

  return (
    <>
      <TopBar title="Feed">
        <Link href="/social/reels" aria-label="Reels" className="flex size-11 items-center justify-center rounded-full bg-uva text-texto-2">
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="4" />
            <path d="M3 8h18M8 3l3 5M14 3l3 5" />
            <path d="M10 11.5v5l4.5-2.5z" fill="currentColor" />
          </svg>
        </Link>
        <Link href="/social/membros" aria-label="Buscar membros" className="flex size-11 items-center justify-center rounded-full bg-uva text-texto-2">
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
        </Link>
      </TopBar>
      {isMemberRole(profile.role) ? <SocialTabs /> : null}
      <StoriesTray me={profile} tray={(tray ?? []) as StoryTrayItem[]} />
      <CheckinPanel points={profile.checkin_points} nextAt={profile.next_checkin_at} />

      {todays.length ? (
        <Panel className="flex flex-col gap-2">
          <span className="font-bold text-sol">🎂 Aniversário hoje</span>
          {todays.map((b) => (
            <Link key={b.id} href={`/social/perfil/${b.username}`} className="flex items-center gap-3 text-texto no-underline">
              <Avatar name={b.nickname} url={b.avatar_url} role={b.role} size={40} />
              <span className="font-bold">{b.nickname}</span>
            </Link>
          ))}
        </Panel>
      ) : null}

      <nav aria-label="Filtro do feed" className="flex gap-2">
        {[
          { href: "/social", label: "Todos", active: scope === "ALL" },
          { href: "/social?ver=amigos", label: "Amigos", active: scope === "FRIENDS" },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-bold no-underline ${t.active ? "bg-lilas text-tinta!" : "bg-uva text-texto-2!"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <FeedList key={scope} initial={posts} scope={scope} meId={profile.id} />
      <NewPostFab />
    </>
  );
}
