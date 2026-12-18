import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { withMediaUrls } from "@/lib/posts";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Post, Role } from "@/lib/types";
import { PostCard } from "../../post-card";
import { Comments, type CommentRow } from "./comments";

export const metadata: Metadata = { title: "Publicação" };

export default async function PostPage({ params }: PageProps<"/social/post/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireProfile();
  const supabase = await createClient();
  const [{ data: post }, { data: comments }] = await Promise.all([
    supabase.rpc("get_post", { p_post: id }),
    supabase.rpc("post_comments_list", { p_post: id }),
  ]);
  if (!post) notFound();
  const [full] = await withMediaUrls(supabase, [post as Post]);

  return (
    <>
      <TopBar title="Publicação" />
      <Link href="/social" className="self-start text-sm font-bold">
        ← Voltar ao feed
      </Link>
      <PostCard post={full} meId={me.id} full />
      <Comments postId={id} meId={me.id} initial={(comments ?? []) as (CommentRow & { role: Role })[]} />
    </>
  );
}
