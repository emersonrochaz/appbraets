import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withMediaUrls } from "@/lib/posts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Post, ProfileDetails } from "@/lib/types";
import { ReelsViewer } from "./reels-viewer";

export const metadata: Metadata = { title: "Reels" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * Reels em tela cheia, um por vez, rolando para cima. `?id=` abre num reel e segue com os
 * mais antigos; `?de=usuario` mostra só os reels dessa pessoa (aba Reels do perfil).
 */
export default async function ReelsPage({ searchParams }: PageProps<"/social/reels">) {
  const me = await requireProfile();
  const sp = await searchParams;
  const id = one(sp.id);
  const from = one(sp.de);
  const supabase = await createClient();

  let authorId: string | null = null;
  let authorName: string | null = null;
  if (from) {
    const { data } = await supabase.rpc("profile_details", { p_username: from });
    const p = data as ProfileDetails | null;
    if (!p) notFound();
    authorId = p.id;
    authorName = p.nickname;
  }

  let first: Post | null = null;
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    const { data } = await supabase.rpc("get_post", { p_post: id });
    const post = data as Post | null;
    if (post && post.kind === "REEL" && (!authorId || post.author.id === authorId)) first = post;
  }
  const { data: rest } = await supabase.rpc("reels_feed", {
    p_author: authorId,
    p_before: first?.created_at ?? null,
    p_limit: 8,
  });
  // Aberto num reel (sem perfil): depois dele vêm os de todo mundo, mais antigos.
  const list = [...(first ? [first] : []), ...((rest ?? []) as Post[])];
  const reels = await withMediaUrls(supabase, list);

  return (
    <ReelsViewer
      key={`${id}:${from}`}
      initial={reels}
      authorId={authorId}
      title={authorName ? `Reels de ${authorName}` : "Reels"}
      meId={me.id}
    />
  );
}
