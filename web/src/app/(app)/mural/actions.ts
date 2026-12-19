"use server";
import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/session";
import { parseEventLink, SUNDAY_CITY_GUILD_ID } from "@/lib/sunday-city";
import { importOfficialEvent, syncOfficialEvents } from "@/lib/sunday-city-sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasLeaderPowers, isStaffProfile } from "@/lib/types";

/** Importar um evento do Sunday City pelo link (staff). Só lê o Discord; nada é escrito lá. */
export async function importOfficial(link: string): Promise<{ error?: string; existed?: boolean }> {
  const me = await getProfile();
  if (!me || !me.is_active || !isStaffProfile(me)) return { error: "Só a staff importa eventos do Sunday City." };
  const parsed = parseEventLink(link);
  if ("error" in parsed) return { error: parsed.error };
  if (parsed.guildId && parsed.guildId !== SUNDAY_CITY_GUILD_ID) return { error: "Esse evento não é do servidor oficial do Sunday City." };
  const r = await importOfficialEvent(parsed.eventId, parsed.invite, me.id);
  if (r.error) return { error: r.error };
  revalidatePath("/mural");
  return { existed: r.existed };
}

/** "Atualizar agora" (staff): reconsulta o Discord se a última leitura tem mais de 1 minuto. */
export async function refreshOfficial(): Promise<{ error?: string; skipped?: boolean }> {
  const me = await getProfile();
  if (!me || !me.is_active || !isStaffProfile(me)) return { error: "Só a staff pede atualização manual." };
  const r = await syncOfficialEvents({ minSeconds: 60 });
  revalidatePath("/mural");
  return { skipped: r.skipped };
}

/**
 * Tirar do Mural (Líder, Admin e Moderador SC): apaga só a cópia do app (importação errada).
 * O evento no Discord não é tocado.
 */
export async function removeOfficial(id: string): Promise<{ error?: string }> {
  const me = await getProfile();
  if (!me || !me.is_active || !(hasLeaderPowers(me) || me.role === "ADMIN")) return { error: "Só Líder e Admins tiram eventos do Mural." };
  if (!/^[0-9]{15,22}$/.test(id)) return { error: "Evento inválido." };
  const { error } = await createAdminClient().from("official_events").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/mural");
  return {};
}
