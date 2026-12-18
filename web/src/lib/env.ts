// Variáveis de ambiente. As NEXT_PUBLIC_* vão para o navegador; as outras ficam só no servidor.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export function serverEnv() {
  const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return {
    serviceKey,
    anthropicKey: process.env.ANTHROPIC_API_KEY ?? "",
    cronSecret: process.env.CRON_SECRET ?? "",
  };
}

export const isSupabaseConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
