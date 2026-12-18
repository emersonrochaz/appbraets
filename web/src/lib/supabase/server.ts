import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";

// Cliente com a sessão de quem está usando: respeita RLS e as funções do banco.
export async function createClient() {
  const cookieStore = await cookies();
  // A biblioteca do Supabase lê o relógio (validade da sessão): isso só acontece por pedido, nunca no prerender.
  await io();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Chamado dentro de um Server Component: o proxy já renova a sessão.
        }
      },
    },
  });
}
