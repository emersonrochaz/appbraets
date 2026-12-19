"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Encerra uma denúncia. A permissão é conferida no banco (resolve_report). Se a
 * publicação denunciada for removida, as fotos dela saem do Storage aqui.
 */
export async function resolveReport(id: string, status: "RESOLVED" | "DISMISSED", note: string, remove: boolean): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resolve_report", {
    p_id: id,
    p_status: status,
    p_note: note,
    p_remove_content: remove,
  });
  if (error) return { error: error.message };
  const paths = Array.isArray(data) ? (data as string[]) : [];
  if (paths.length) {
    // "bucket:caminho" (arquivos do chat) ou só o caminho (fotos de publicação, bucket posts).
    const byBucket = new Map<string, string[]>();
    for (const p of paths) {
      const [bucket, path] = p.includes(":") ? [p.slice(0, p.indexOf(":")), p.slice(p.indexOf(":") + 1)] : ["posts", p];
      byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), path]);
    }
    try {
      const admin = createAdminClient();
      for (const [bucket, list] of byBucket) await admin.storage.from(bucket).remove(list);
    } catch {
      // O conteúdo já saiu do app; arquivos soltos não aparecem para ninguém.
    }
  }
  revalidatePath("/admin/denuncias");
  return {};
}
