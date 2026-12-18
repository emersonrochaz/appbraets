import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Post } from "@/lib/types";

/**
 * As fotos das publicações ficam num bucket privado: o servidor pede links assinados
 * (valem 1 hora) só para as publicações que a pessoa pode ver (a regra está no Storage).
 */
export async function withMediaUrls(supabase: SupabaseClient, posts: Post[], onlyFirst = false): Promise<Post[]> {
  const paths = posts.flatMap((p) => (onlyFirst ? p.media.slice(0, 1) : p.media).map((m) => m.path));
  if (!paths.length) return posts;
  const { data } = await supabase.storage.from("posts").createSignedUrls(paths, 3600);
  const url = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return posts.map((p) => ({ ...p, media: p.media.map((m) => ({ ...m, url: url.get(m.path) ?? undefined })) }));
}
