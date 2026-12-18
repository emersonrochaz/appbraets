"use server";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { z } from "zod";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { isValidPassword } from "@/lib/password";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; ok?: string };

/** Confere a senha atual sem mexer na sessão de quem está logado. */
async function checkPassword(email: string, password: string) {
  const probe = createPlainClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await probe.auth.signInWithPassword({ email, password });
  if (!error) await probe.auth.signOut().catch(() => undefined);
  return !error;
}

async function me() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_profile");
  return { supabase, profile: data as { id: string; email: string; is_active: boolean } | null };
}

/** Trocar e-mail (RF-11): pede a senha atual. */
export async function changeEmail(currentPassword: string, newEmail: string): Promise<Result> {
  const email = newEmail.trim().toLowerCase();
  if (!z.string().email().max(255).safeParse(email).success) return { error: "Informe um e-mail válido." };
  const { profile } = await me();
  if (!profile?.is_active) return { error: "Sua sessão expirou. Entre de novo." };
  if (email === profile.email.toLowerCase()) return { error: "Esse já é o seu e-mail." };
  if (!(await checkPassword(profile.email, currentPassword))) return { error: "A senha atual não confere." };

  const admin = createAdminClient();
  const { data: taken } = await admin.from("users").select("id").ilike("email", email).maybeSingle();
  if (taken) return { error: "Esse e-mail já é de outra conta." };
  const { error } = await admin.auth.admin.updateUserById(profile.id, { email, email_confirm: true });
  if (error) return { error: "Não deu para trocar o e-mail agora. Tente de novo." };
  await admin.from("users").update({ email }).eq("id", profile.id);
  return { ok: "E-mail trocado. Use o novo e-mail para entrar." };
}

/** Trocar senha (RF-11): pede a senha atual. */
export async function changePassword(currentPassword: string, newPassword: string, confirm: string): Promise<Result> {
  if (!isValidPassword(newPassword)) return { error: "A senha nova não cumpre as regras." };
  if (newPassword !== confirm) return { error: "As duas senhas não são iguais." };
  const { supabase, profile } = await me();
  if (!profile?.is_active) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await checkPassword(profile.email, currentPassword))) return { error: "A senha atual não confere." };
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: "Não deu para trocar a senha agora. Tente de novo." };
  return { ok: "Senha trocada." };
}
