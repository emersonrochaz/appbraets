"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Excluir conta (só Líder, Admins e Moderador SC). A permissão é conferida no banco
 * (delete_user_account); depois o login da pessoa é bloqueado no Supabase Auth.
 */
export async function deleteAccount(userId: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_user_account", { p_user: userId });
  if (error) return { error: error.message };
  try {
    const admin = createAdminClient();
    await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  } catch {
    // A conta já saiu do app; o bloqueio do login é uma camada a mais.
  }
  revalidatePath("/admin");
  return {};
}
