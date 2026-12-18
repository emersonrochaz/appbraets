import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Tarefa diária:
 * - RN22: apaga do Storage os prints com mais de 90 dias. A análise e a decisão ficam.
 * - Bræts Social: de quem tem mais de 30 publicações, apaga as que passam das 30 mais
 *   recentes e têm mais de 30 dias (as fixadas ficam), para poupar o armazenamento.
 * - Stories: os vencidos (24 h) saem; as fotos que não estão em nenhum destaque saem do Storage.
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
  return NextResponse.json({ ...prints, posts_photos_removed: posts, stories_photos_removed: stories });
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

async function purgePosts(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin.rpc("purge_old_posts", { p_keep: 30, p_days: 30 });
  if (error || !Array.isArray(data) || !data.length) return 0;
  const paths = data as string[];
  for (let i = 0; i < paths.length; i += 500) {
    await admin.storage.from("posts").remove(paths.slice(i, i + 500));
  }
  return paths.length;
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
