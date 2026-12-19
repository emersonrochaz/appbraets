import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { storyUrls } from "@/lib/posts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Highlight, ProfileDetails, Story, StoryTrayItem } from "@/lib/types";
import { StoriesViewer, storiesHref } from "../stories-client";

export const metadata: Metadata = { title: "Stories" };

const list = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : (v ?? "")).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50);

/**
 * Stories ativos (24 h) de uma pessoa. `eu` abre os meus. Ao acabar, segue para a próxima pessoa
 * na ordem das bolinhas do feed: a fila vai na URL (`fila` = próximas, `ant` = anteriores) para a
 * ordem não mudar no caminho (quem já foi visto desce na lista do feed).
 */
export default async function StoriesPage({ params, searchParams }: PageProps<"/social/stories/[username]">) {
  const me = await requireProfile();
  const { username } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const name = username === "eu" ? me.username : decodeURIComponent(username);
  const { data } = await supabase.rpc("profile_details", { p_username: name });
  const p = data as ProfileDetails | null;
  if (!p) notFound();
  const isMe = p.id === me.id;

  const [{ data: rows }, { data: hl }] = await Promise.all([
    supabase.rpc("user_stories", { p_user: p.id }),
    isMe ? supabase.rpc("user_highlights", { p_user: me.id }) : Promise.resolve({ data: [] }),
  ]);
  const stories = (rows ?? []) as Story[];

  // Fila de pessoas: veio do feed (sem fila na URL) = ordem atual das bolinhas.
  let next = list(sp.fila);
  let prev = list(sp.ant);
  const chained = "fila" in sp || "ant" in sp;
  if (!chained) {
    const { data: tray } = await supabase.rpc("stories_tray");
    const others = ((tray ?? []) as StoryTrayItem[]).filter((t) => !t.is_me).map((t) => t.username);
    const at = others.indexOf(p.username);
    next = isMe ? others : at < 0 ? [] : others.slice(at + 1);
    prev = isMe || at < 0 ? [] : others.slice(0, at);
  }
  if (!stories.length) {
    // No meio da sequência, os stories dessa pessoa venceram: pula para a próxima.
    if (chained && next.length) redirect(storiesHref(next[0], next.slice(1), prev));
    if (chained) redirect("/social");
    redirect(isMe ? "/social/stories/novo" : `/social/perfil/${p.username}`);
  }
  const urls = await storyUrls(supabase, stories.map((s) => s.storage_path));
  const withUrls = stories.map((s) => ({ ...s, url: urls.get(s.storage_path) }));
  const firstUnseen = withUrls.findIndex((s) => !s.seen);
  const fromEnd = sp.fim === "1";

  return (
    <StoriesViewer
      key={p.id}
      stories={withUrls}
      startAt={fromEnd ? withUrls.length - 1 : isMe || firstUnseen < 0 ? 0 : firstUnseen}
      next={next}
      prev={prev}
      owner={{ username: p.username, nickname: p.nickname, avatar_url: p.avatar_url, role: p.role }}
      isMe={isMe}
      highlights={(hl ?? []) as Highlight[]}
    />
  );
}
