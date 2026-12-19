"use server";
import { withMediaUrls } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";
import type { Post } from "@/lib/types";

/** Próxima página do feed (ou da grade de um perfil), já com os links das fotos. */
export async function loadFeed(scope: "ALL" | "FRIENDS", before: string): Promise<Post[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("feed", { p_scope: scope, p_before: before, p_limit: 10 });
  return withMediaUrls(supabase, (data ?? []) as Post[]);
}

export async function loadProfilePosts(userId: string, before: string): Promise<Post[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_posts", { p_user: userId, p_before: before, p_limit: 30 });
  return withMediaUrls(supabase, (data ?? []) as Post[], true);
}

/** Mais reels (tela /social/reels), de todos ou de uma pessoa. */
export async function loadReels(authorId: string | null, before: string): Promise<Post[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("reels_feed", { p_author: authorId, p_before: before, p_limit: 8 });
  return withMediaUrls(supabase, (data ?? []) as Post[]);
}

/** Próxima página das abas Reels e Marcações do perfil (só a capa). */
export async function loadProfileTab(tab: "reels" | "marcacoes", userId: string, before: string): Promise<Post[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc(tab === "reels" ? "profile_reels" : "profile_tagged", { p_user: userId, p_before: before, p_limit: 30 });
  return withMediaUrls(supabase, (data ?? []) as Post[], true);
}
