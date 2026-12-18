import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { analyzeIncident } from "@/lib/moderation/ai";
import { CASE_ACTION_LABEL, GRAVIDADE, type CaseAction } from "@/lib/moderation/schema";
import { loadArticles, modGuard } from "@/lib/moderation/server";
import { createAdminClient } from "@/lib/supabase/admin";

// A análise com imagens pode levar alguns minutos.
export const maxDuration = 300;

const MEDIA = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 5 * 1024 * 1024;

const NewCase = z.object({
  images: z
    .array(z.object({ path: z.string().min(1), mediaType: z.enum(MEDIA), size: z.number().int().positive().max(MAX_BYTES) }))
    .min(1, "Envie pelo menos 1 print.")
    .max(5, "Envie no máximo 5 prints."),
  context: z.string().max(4000).nullish(),
  discordId: z.string().trim().max(32).nullish(),
  nick: z.string().trim().max(64).nullish(),
  conflict: z.boolean(),
});
const Reanalyze = z.object({ caseId: z.string().uuid() });

/**
 * Ocorrência (RN20): cria o caso com os prints já enviados ao Storage e pede a análise à IA.
 * Com { caseId } analisa de novo um caso existente ("Tentar de novo").
 */
export async function POST(request: NextRequest) {
  const guard = await modGuard();
  if ("error" in guard) return guard.error;
  const { profile } = guard;
  const admin = createAdminClient();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  let caseId: string;
  const re = Reanalyze.safeParse(body);
  if (re.success) {
    caseId = re.data.caseId;
  } else {
    const parsed = NewCase.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Confira os dados." }, { status: 400 });
    }
    const d = parsed.data;
    // Cada um só anexa os próprios uploads (pasta {uid}/ no bucket privado).
    if (d.images.some((i) => !i.path.startsWith(`${profile.id}/`) || i.path.includes(".."))) {
      return NextResponse.json({ error: "Print inválido." }, { status: 400 });
    }
    const { data: created, error } = await admin
      .from("server_mod_cases")
      .insert({
        opened_by: profile.id,
        opened_by_tier: profile.server_mod_tier,
        context: d.context?.trim() || null,
        offender_discord_id: d.discordId || null,
        offender_nick: d.nick || null,
        conflict_of_interest: d.conflict,
      })
      .select("id")
      .single();
    if (error || !created) return NextResponse.json({ error: "Não deu para registrar o caso." }, { status: 500 });
    caseId = created.id;
    const { error: imgErr } = await admin.from("server_mod_case_images").insert(
      d.images.map((i) => ({ case_id: caseId, storage_path: i.path, media_type: i.mediaType, size_bytes: i.size })),
    );
    if (imgErr) return NextResponse.json({ error: "Não deu para guardar os prints.", caseId }, { status: 500 });
    // Conflito de interesses: o app não analisa punição (RN20).
    if (d.conflict) return NextResponse.json({ caseId, conflict: true });
  }

  const { data: c } = await admin
    .from("server_mod_cases")
    .select("id, context, offender_discord_id, offender_nick, conflict_of_interest, status, opened_by")
    .eq("id", caseId)
    .maybeSingle();
  if (!c) return NextResponse.json({ error: "Caso não encontrado." }, { status: 404 });
  if (c.conflict_of_interest && c.opened_by === profile.id) {
    return NextResponse.json({ caseId, conflict: true });
  }
  if (c.status === "ARCHIVED") return NextResponse.json({ error: "Este caso está arquivado." }, { status: 400 });

  const { data: imgs } = await admin
    .from("server_mod_case_images")
    .select("storage_path, media_type")
    .eq("case_id", caseId)
    .is("deleted_at", null)
    .gt("expires_at", new Date().toISOString());
  if (!imgs?.length) return NextResponse.json({ error: "Os prints deste caso não estão mais disponíveis.", caseId }, { status: 400 });

  const images: { mediaType: (typeof MEDIA)[number]; base64: string }[] = [];
  for (const img of imgs) {
    const { data: file, error } = await admin.storage.from("mod-evidence").download(img.storage_path);
    if (error || !file) {
      return NextResponse.json({ error: "Um dos prints não foi encontrado. Envie de novo.", caseId }, { status: 400 });
    }
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "Cada print pode ter até 5 MB.", caseId }, { status: 400 });
    images.push({ mediaType: img.media_type as (typeof MEDIA)[number], base64: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }

  // Reincidência: casos anteriores do mesmo ID do Discord.
  const priorCases: { date: string; summary: string }[] = [];
  if (c.offender_discord_id) {
    const { data: prior } = await admin
      .from("server_mod_cases")
      .select("created_at, decision_action, decision_mute_minutes, ai_analysis, context")
      .eq("offender_discord_id", c.offender_discord_id)
      .neq("id", caseId)
      .order("created_at", { ascending: false })
      .limit(10);
    for (const p of prior ?? []) {
      const grav = (p.ai_analysis as { gravidade?: keyof typeof GRAVIDADE } | null)?.gravidade;
      const action = p.decision_action ? CASE_ACTION_LABEL[p.decision_action as CaseAction] : "sem decisão registrada";
      priorCases.push({
        date: new Date(p.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
        summary: [
          `decisão: ${action}${p.decision_mute_minutes ? ` (${p.decision_mute_minutes} min)` : ""}`,
          grav ? `gravidade: ${GRAVIDADE[grav].label}` : null,
          p.context ? `contexto: ${String(p.context).slice(0, 200)}` : null,
        ]
          .filter(Boolean)
          .join("; "),
      });
    }
  }

  const result = await analyzeIncident({
    tier: profile.server_mod_tier,
    images,
    context: c.context,
    discordId: c.offender_discord_id,
    nick: c.offender_nick,
    priorCases,
    articles: await loadArticles(),
  });

  if (!result.ok) {
    await admin.from("server_mod_cases").update({ ai_error: result.message }).eq("id", caseId);
    return NextResponse.json({ caseId, aiFailed: true, reason: result.reason });
  }
  await admin
    .from("server_mod_cases")
    .update({ ai_analysis: result.analysis, ai_model: result.model, ai_error: null })
    .eq("id", caseId);
  return NextResponse.json({ caseId });
}
