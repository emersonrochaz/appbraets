import "server-only";
import { NextResponse } from "next/server";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile } from "@/lib/types";
import type { Article } from "./ai";

/** Para Route Handlers: só passa quem tem acesso à Moderação Servidor (RN18). */
export async function modGuard(): Promise<{ profile: MyProfile & { server_mod_tier: NonNullable<MyProfile["server_mod_tier"]> } } | { error: NextResponse }> {
  const profile = await getProfile();
  if (!profile) return { error: NextResponse.json({ error: "Entre de novo." }, { status: 401 }) };
  if (!profile.is_active || profile.role === "WAITLIST" || !profile.server_mod_access || !profile.server_mod_tier) {
    return { error: NextResponse.json({ error: "Essa área não está liberada para você." }, { status: 403 }) };
  }
  return { profile: profile as MyProfile & { server_mod_tier: NonNullable<MyProfile["server_mod_tier"]> } };
}

export async function loadArticles(): Promise<Article[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("server_mod_articles")
    .select("slug, title, section, body_md")
    .order("sort_order");
  return (data ?? []) as Article[];
}

/** Troca `storage:mod-articles/caminho` por links assinados (1 h) antes de mostrar o Markdown. */
export async function resolveArticleImages(md: string) {
  const re = /storage:mod-articles\/([^\s)]+)/g;
  const paths = [...new Set([...md.matchAll(re)].map((m) => m[1]))];
  if (!paths.length) return md;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("mod-articles").createSignedUrls(paths, 3600);
  const map = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return md.replace(re, (all, p: string) => map.get(p) ?? all);
}
