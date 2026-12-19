import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { syncOfficialEvents } from "@/lib/sunday-city-sync";

export const maxDuration = 120;

/**
 * Mural 2.0: reconsulta no Discord os eventos oficiais do Sunday City (a cada 5 minutos, chamada
 * pelo pg_cron do Supabase com o CRON_SECRET). Grava os dados válidos mais recentes, marca falhas
 * e manda as notificações (novo, mudou, começa em breve).
 */
export async function GET(request: NextRequest) {
  const { cronSecret } = serverEnv();
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  // 4 min: o cron de 5 em 5 nunca é barrado pelo próprio intervalo.
  const result = await syncOfficialEvents({ minSeconds: 240 });
  return NextResponse.json(result);
}
