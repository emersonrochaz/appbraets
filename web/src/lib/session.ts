import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isMemberRole, isStaffProfile, type MyProfile } from "@/lib/types";

/** Perfil de quem está logado (ou null). Uma consulta por requisição. */
export const getProfile = cache(async (): Promise<MyProfile | null> => {
  const supabase = await createClient();
  // O proxy já validou a sessão; aqui basta conferir o token localmente (getClaims).
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return null;
  const { data } = await supabase.rpc("my_profile");
  return (data as MyProfile | null) ?? null;
});

/** Exige login e perfil ativo; perfil desativado só vê a tela Reativar (RN00.2). */
export async function requireProfile() {
  const profile = await getProfile();
  if (!profile) redirect("/entrar");
  if (!profile.is_active) redirect("/reativar");
  return profile;
}

/** Início, Mural, Eventos e BOX: só membros (Aliado e Lista de Espera ficam de fora). */
export async function requireMember() {
  const profile = await requireProfile();
  if (!isMemberRole(profile.role)) redirect("/social?aviso=area");
  return profile;
}

/** Administração: Líder, Admin, Moderador e Moderador SC (CA-16, 0004). */
export async function requireStaff() {
  const profile = await requireMember();
  if (!isStaffProfile(profile)) redirect("/inicio?aviso=area");
  return profile;
}

/** Moderação Servidor: só com acesso específico (RN18, CA-30). */
export async function requireModAccess() {
  const profile = await requireMember();
  if (!profile.server_mod_access || !profile.server_mod_tier) redirect("/inicio?aviso=moderacao");
  return profile as MyProfile & { server_mod_tier: NonNullable<MyProfile["server_mod_tier"]> };
}

export const homeFor = (p: Pick<MyProfile, "role" | "is_active">) =>
  !p.is_active ? "/reativar" : isMemberRole(p.role) ? "/inicio" : "/social";
