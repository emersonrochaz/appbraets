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
    try {
      await createAdminClient().storage.from("posts").remove(paths);
    } catch {
      // A publicação já saiu do app; as fotos soltas não aparecem para ninguém.
    }
  }
  revalidatePath("/admin/denuncias");
  return {};
}
