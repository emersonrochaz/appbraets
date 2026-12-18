import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, serverEnv } from "@/lib/env";

// Cliente com a chave secreta: ignora RLS. Só no servidor e só depois de validar a permissão.
export function createAdminClient() {
  const { serviceKey } = serverEnv();
  if (!serviceKey) throw new Error("SUPABASE_SECRET_KEY não configurada.");
  return createClient(SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
