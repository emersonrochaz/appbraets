import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Post } from "@/lib/types";

/**
 * As fotos das publicações ficam num bucket privado: o servidor pede links assinados
 * (valem 1 hora) só para as publicações que a pessoa pode ver (a regra está no Storage).
 */
export async function withMediaUrls(supabase: SupabaseClient, posts: Post[], onlyFirst = false): Promise<Post[]> {
  // Caminho começando com "/" é arte do próprio app (ex.: publicações automáticas da Liga BlackJack).
  const paths = posts.flatMap((p) => (onlyFirst ? p.media.slice(0, 1) : p.media).map((m) => m.path)).filter((p) => !p.startsWith("/"));
  const { data } = paths.length ? await supabase.storage.from("posts").createSignedUrls(paths, 3600) : { data: [] };
  const url = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return posts.map((p) => ({
    ...p,
    media: p.media.map((m) => ({ ...m, url: m.path.startsWith("/") ? m.path : (url.get(m.path) ?? undefined) })),
  }));
}

/** Links assinados (1 hora) das fotos de stories e destaques, no bucket privado `stories`. */
export async function storyUrls(supabase: SupabaseClient, paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (!list.length) return new Map();
  const { data } = await supabase.storage.from("stories").createSignedUrls(list, 3600);
  const out = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}
