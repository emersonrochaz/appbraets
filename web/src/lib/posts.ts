import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Post } from "@/lib/types";

/**
 * As fotos das publicações ficam num bucket privado: o servidor pede links assinados
 * (valem 1 hora) só para as publicações que a pessoa pode ver (a regra está no Storage).
 * Vídeos dos reels ficam no bucket `reels`; a capa deles fica em `posts`.
 * `onlyFirst` (grades): só a primeira mídia, e do vídeo só a capa.
 */
export async function withMediaUrls(supabase: SupabaseClient, posts: Post[], onlyFirst = false): Promise<Post[]> {
  // Caminho começando com "/" é arte do próprio app (ex.: publicações automáticas da Liga BlackJack).
  const own = (p: string | null | undefined): p is string => !!p && !p.startsWith("/");
  const media = posts.flatMap((p) => (onlyFirst ? p.media.slice(0, 1) : p.media));
  const images = [
    ...media.filter((m) => m.type !== "VIDEO").map((m) => m.path),
    ...media.map((m) => m.poster),
  ].filter(own);
  const videos = onlyFirst ? [] : media.filter((m) => m.type === "VIDEO").map((m) => m.path).filter(own);
  const [{ data: a }, { data: b }] = await Promise.all([
    images.length ? supabase.storage.from("posts").createSignedUrls([...new Set(images)], 3600) : Promise.resolve({ data: [] }),
    videos.length ? supabase.storage.from("reels").createSignedUrls([...new Set(videos)], 3600) : Promise.resolve({ data: [] }),
  ]);
  const img = new Map((a ?? []).map((d) => [d.path, d.signedUrl]));
  const vid = new Map((b ?? []).map((d) => [d.path, d.signedUrl]));
  const link = (map: Map<string | null, string | null>, p: string | null | undefined) =>
    !p ? undefined : p.startsWith("/") ? p : (map.get(p) ?? undefined);
  return posts.map((p) => ({
    ...p,
    media: p.media.map((m) => {
      const isVideo = m.type === "VIDEO";
      const url = isVideo ? link(vid, m.path) : link(img, m.path);
      return { ...m, url, thumb: isVideo ? link(img, m.poster) : url };
    }),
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
