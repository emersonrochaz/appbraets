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
