import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { filesByBucket } from "@/lib/post-files";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Tarefa diária:
 * - RN22: apaga do Storage os prints com mais de 90 dias. A análise e a decisão ficam.
 * - Bræts Social: de quem tem mais de 30 publicações, apaga as que passam das 30 mais
 *   recentes e têm mais de 30 dias (as fixadas ficam), para poupar o armazenamento. Vale
 *   também para os reels (vídeo no bucket `reels`, capa em `posts`).
 * - Stories: os vencidos (24 h) saem; as fotos que não estão em nenhum destaque saem do Storage.
 * - Chat 2.0: fotos, vídeos, documentos e áudios mais velhos que o prazo (Admin → limites,
 *   padrão 90 dias) saem do Storage; a mensagem fica como "mídia expirada". Envios abandonados
 *   (subiram e não viraram mensagem/figurinha em 1 dia) também saem. Figurinhas ficam.
 */
export async function GET(request: NextRequest) {
  const { cronSecret } = serverEnv();
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const admin = createAdminClient();
  const posts = await purgePosts(admin);
  const stories = await purgeStories(admin);
  const prints = await purgePrints(admin);
  const chat = await purgeChat(admin);
  return NextResponse.json({ ...prints, posts_photos_removed: posts, stories_photos_removed: stories, chat_files_removed: chat });
}

async function purgeStories(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin.rpc("purge_expired_stories");
  if (error || !Array.isArray(data) || !data.length) return 0;
  const paths = data as string[];
  for (let i = 0; i < paths.length; i += 500) {
    await admin.storage.from("stories").remove(paths.slice(i, i + 500));
  }
  return paths.length;
}

async function purgeChat(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin.rpc("purge_chat_media", {});
  if (error || !Array.isArray(data) || !data.length) return 0;
  const byBucket = new Map<string, string[]>();
  for (const p of data as string[]) {
    const i = p.indexOf(":");
    if (i < 1) continue;
    const bucket = p.slice(0, i);
    byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), p.slice(i + 1)]);
  }
  for (const [bucket, list] of byBucket) {
    for (let i = 0; i < list.length; i += 500) await admin.storage.from(bucket).remove(list.slice(i, i + 500));
  }
  return data.length;
}

async function purgePosts(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin.rpc("purge_old_posts", { p_keep: 30, p_days: 30 });
  if (error || !Array.isArray(data) || !data.length) return 0;
  // Fotos e capas no bucket `posts`; vídeos dos reels vêm como "reels:caminho" (0025).
  for (const [bucket, paths] of filesByBucket(data as string[])) {
    for (let i = 0; i < paths.length; i += 500) await admin.storage.from(bucket).remove(paths.slice(i, i + 500));
  }
  return data.length;
}

async function purgePrints(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin
    .from("server_mod_case_images")
    .select("id, storage_path")
    .is("deleted_at", null)
    .lte("expires_at", new Date().toISOString())
    .limit(500);
  if (!data?.length) return { removed: 0 };

  const { error } = await admin.storage.from("mod-evidence").remove(data.map((d) => d.storage_path));
  if (error) return { removed: 0, error: error.message };
  await admin
    .from("server_mod_case_images")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", data.map((d) => d.id));
  return { removed: data.length };
}
