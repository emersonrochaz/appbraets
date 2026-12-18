"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isValidPassword } from "@/lib/password";
import { homeFor } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile } from "@/lib/types";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  ok?: string;
  values?: Record<string, string>;
} | null;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

// ---------------------------------------------------------------- Entrar (RN00.2)
export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const identifier = String(form.get("identifier") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const values = { identifier };
  if (!identifier || !password) return { error: "Preencha o e-mail ou nome de usuário e a senha.", values };

  let email = identifier;
  if (!identifier.includes("@")) {
    const admin = createAdminClient();
    const { data } = await admin.from("users").select("email").ilike("username", escapeLike(identifier)).maybeSingle();
    if (!data) return { error: "E-mail, usuário ou senha não conferem.", values };
    email = data.email;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "E-mail, usuário ou senha não conferem.", values };

  const { data: profile } = await supabase.rpc("my_profile");
  redirect(profile ? homeFor(profile as MyProfile) : "/social");
}

// ---------------------------------------------------------------- Cadastro (RN00, RN00.1)
const signUpSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(100),
  birth_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de nascimento.")
    .refine((d) => new Date(d) < new Date(), "Informe a data de nascimento."),
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.]{3,50}$/, "Use de 3 a 50 letras, números, ponto ou sublinhado."),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido.").max(255),
  password: z.string().refine(isValidPassword, "A senha não cumpre as regras."),
  nickname: z.string().trim().min(1, "Informe o nickname do jogo.").max(50),
  game_tag: z.string().trim().min(1, "Informe o ID do jogador.").max(50),
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const values = Object.fromEntries(
    ["name", "birth_date", "username", "email", "nickname", "game_tag"].map((k) => [k, String(form.get(k) ?? "")]),
  );
  const parsed = signUpSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Confira os campos marcados.", fieldErrors, values };
  }
  const v = parsed.data;
  const admin = createAdminClient();

  // Únicos: nome de usuário, e-mail, nickname e ID do jogo (CA-00b).
  const checks = [
    ["username", v.username, "Já tem alguém com esse nome de usuário."],
    ["email", v.email, "Já tem alguém com esse e-mail."],
    ["nickname", v.nickname, "Já tem alguém com esse nickname."],
    ["game_tag", v.game_tag, "Já tem alguém com esse ID do jogo."],
  ] as const;
  const fieldErrors: Record<string, string> = {};
  for (const [col, value, msg] of checks) {
    const { count } = await admin.from("users").select("id", { count: "exact", head: true }).ilike(col, escapeLike(value));
    if (count) fieldErrors[col] = msg;
  }
  if (Object.keys(fieldErrors).length) return { error: "Confira os campos marcados.", fieldErrors, values };

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: v.email,
    password: v.password,
    email_confirm: true,
  });
  if (authError || !created.user) {
    if (/already|registered|exists/i.test(authError?.message ?? ""))
      return { error: "Confira os campos marcados.", fieldErrors: { email: "Já tem alguém com esse e-mail." }, values };
    return { error: "Não deu para criar a conta agora. Tente de novo.", values };
  }

  const { error: profileError } = await admin.from("users").insert({
    id: created.user.id,
    name: v.name,
    username: v.username,
    birth_date: v.birth_date,
    email: v.email,
    nickname: v.nickname,
    game_tag: v.game_tag,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Algum dado já está em uso por outra pessoa. Confira e tente de novo.", values };
  }

  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email: v.email, password: v.password });
  redirect("/social?bemvindo=1");
}

// ---------------------------------------------------------------- Esqueci minha senha (RN00.3)
export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!z.string().email().safeParse(email).success) return { error: "Informe um e-mail válido." };
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/redefinir-senha`,
  });
  // Sempre a mesma resposta, para não revelar quais e-mails têm cadastro.
  return { ok: "Se esse e-mail tiver cadastro, o link chega em instantes e vale por 1 hora." };
}

// ---------------------------------------------------------------- Redefinir senha (RN00.3)
export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");

  const jar = await cookies();
  if (!jar.get("braets_recovery")) return { error: "Este link não vale mais." };
  if (!isValidPassword(password)) return { error: "A senha nova não cumpre as regras." };
  if (password !== confirm) return { error: "As duas senhas não são iguais." };

  const supabase = await createClient();
  const { data: profile } = await supabase.rpc("my_profile");
  const p = profile as MyProfile | null;
  if (!p) return { error: "Este link não vale mais." };
  if (p.username.toLowerCase() !== username || p.email.toLowerCase() !== email) {
    return { error: "Esse nome de usuário e esse e-mail não são da mesma conta." };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Não deu para trocar a senha. Peça um link novo." };
  jar.delete("braets_recovery");
  redirect(homeFor(p) + "?aviso=senha");
}

// ---------------------------------------------------------------- Sair
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/entrar");
}

// ---------------------------------------------------------------- Reativar (RN00.4)
export async function reactivate() {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reactivate_self");
  if (error) return { error: error.message };
  const { data } = await supabase.rpc("my_profile");
  redirect(homeFor(data as MyProfile));
}
