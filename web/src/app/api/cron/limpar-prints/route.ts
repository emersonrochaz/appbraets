import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** Tarefa diária (RN22): apaga do Storage os prints com mais de 90 dias. A análise e a decisão ficam. */
export async function GET(request: NextRequest) {
  const { cronSecret } = serverEnv();
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const admin = createAdminClient();
  const { data } = await admin
    .from("server_mod_case_images")
    .select("id, storage_path")
    .is("deleted_at", null)
    .lte("expires_at", new Date().toISOString())
    .limit(500);
  if (!data?.length) return NextResponse.json({ removed: 0 });

  const { error } = await admin.storage.from("mod-evidence").remove(data.map((d) => d.storage_path));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await admin
    .from("server_mod_case_images")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", data.map((d) => d.id));
  return NextResponse.json({ removed: data.length });
}
