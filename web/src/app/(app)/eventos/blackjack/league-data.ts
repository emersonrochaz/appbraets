import "server-only";
import type { LeagueHome } from "@/lib/blackjack/league";
import { createClient } from "@/lib/supabase/server";

/** Estado da Liga para a pessoa. Sem a migration 0024 (ou sem acesso) a Liga simplesmente não aparece. */
export async function loadLeague(): Promise<LeagueHome> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("league_home");
  if (error || !data) return { visible: false, enabled: false, live_tips: false, rules: {} };
  return data as LeagueHome;
}
