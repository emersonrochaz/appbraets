import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { storyUrls } from "@/lib/posts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Highlight, ProfileDetails, Story } from "@/lib/types";
import { StoriesViewer } from "../stories-client";

export const metadata: Metadata = { title: "Stories" };

/** Stories ativos (24 h) de uma pessoa. `eu` abre os meus. */
export default async function StoriesPage({ params }: PageProps<"/social/stories/[username]">) {
  const me = await requireProfile();
  const { username } = await params;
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
  if (!stories.length) redirect(isMe ? "/social/stories/novo" : `/social/perfil/${p.username}`);
  const urls = await storyUrls(supabase, stories.map((s) => s.storage_path));
  const withUrls = stories.map((s) => ({ ...s, url: urls.get(s.storage_path) }));
  const firstUnseen = withUrls.findIndex((s) => !s.seen);

  return (
    <StoriesViewer
      stories={withUrls}
      startAt={isMe || firstUnseen < 0 ? 0 : firstUnseen}
      owner={{ username: p.username, nickname: p.nickname, avatar_url: p.avatar_url, role: p.role }}
      isMe={isMe}
      highlights={(hl ?? []) as Highlight[]}
    />
  );
}
