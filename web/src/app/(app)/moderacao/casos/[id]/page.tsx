import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Notice, Panel } from "@/components/ui";
import { dateTime } from "@/lib/format";
import {
  ACAO_LABEL,
  CASE_ACTION_LABEL,
  CASE_STATUS,
  CONFIANCA_LABEL,
  ESCALATION_LABEL,
  GRAVIDADE,
  formatMinutes,
  tierMuteLimit,
  type Analise,
  type CaseAction,
  type CaseStatus,
  type EscalationTarget,
} from "@/lib/moderation/schema";
import { requireModAccess } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { TIER_LABEL, type ModTier } from "@/lib/types";
import { ArchiveButton, CopyBlock, DecideButton, RetryButton } from "./case-client";

export const metadata: Metadata = { title: "Caso" };

type CaseRow = {
  id: string;
  opened_by: string;
  opened_by_tier: ModTier;
  context: string | null;
  offender_discord_id: string | null;
  offender_nick: string | null;
  conflict_of_interest: boolean;
  ai_analysis: Analise | null;
  ai_error: string | null;
  status: CaseStatus;
  decision_action: CaseAction | null;
  decision_mute_minutes: number | null;
  escalated_to: EscalationTarget | null;
  followed_ai: boolean | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
  opener: { nickname: string } | null;
  decider: { nickname: string } | null;
};

export default async function CasoPage({ params, searchParams }: PageProps<"/moderacao/casos/[id]">) {
  const profile = await requireModAccess();
  const { id } = await params;
  const { ia } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();

  const { data } = await supabase
    .from("server_mod_cases")
    .select(
      "*, opener:users!server_mod_cases_opened_by_fkey(nickname), decider:users!server_mod_cases_decided_by_fkey(nickname)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const c = data as unknown as CaseRow;

  const [{ data: images }, { data: prior }] = await Promise.all([
    supabase.from("server_mod_case_images").select("id, storage_path, expires_at, deleted_at").eq("case_id", id).order("created_at"),
    c.offender_discord_id
      ? supabase
          .from("server_mod_cases")
          .select("id, created_at, status, decision_action")
          .eq("offender_discord_id", c.offender_discord_id)
          .neq("id", id)
          .order("created_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] as { id: string; created_at: string; status: CaseStatus; decision_action: CaseAction | null }[] }),
  ]);

  // Prints: só por link assinado, e só enquanto não vencem (RN22).
  const now = new Date().getTime();
  const live = (images ?? []).filter((i) => !i.deleted_at && new Date(i.expires_at).getTime() > now);
  const { data: signed } = live.length
    ? await supabase.storage.from("mod-evidence").createSignedUrls(live.map((i) => i.storage_path), 600)
    : { data: [] };
  const urlOf = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const a = c.ai_analysis;
  const st = CASE_STATUS[c.status];
  const mine = c.opened_by === profile.id;
  const blockedByConflict = c.conflict_of_interest && mine;
  const decided = c.status === "DECIDED" || c.status === "ESCALATED";
  const archived = c.status === "ARCHIVED";
  const who = c.offender_nick || c.offender_discord_id || "Sem identificação";

  return (
    <div className="flex flex-col gap-4 pb-24">
      <Link href="/moderacao/casos" className="text-sm">
        ← Casos
      </Link>

      {prior?.length ? (
        <Panel className="flex flex-col gap-2 border border-sol/40">
          <strong className="text-sol">Casos anteriores deste jogador</strong>
          <ul className="flex flex-col gap-1 text-sm">
            {prior.map((p) => (
              <li key={p.id}>
                <Link href={`/moderacao/casos/${p.id}`}>
                  {dateTime(p.created_at)} — {p.decision_action ? CASE_ACTION_LABEL[p.decision_action as CaseAction] : CASE_STATUS[p.status as CaseStatus].label}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[26px] leading-tight">{who}</h2>
          <Badge color={st.color}>{st.label}</Badge>
        </div>
        <span className="text-sm text-texto-2">
          {c.offender_discord_id ? `ID ${c.offender_discord_id} · ` : ""}Aberto {dateTime(c.created_at)} por {c.opener?.nickname ?? "—"} ({TIER_LABEL[c.opened_by_tier]})
        </span>
      </header>

      <div className="flex gap-2 overflow-x-auto">
        {(images ?? []).map((img, i) => {
          const url = urlOf.get(img.storage_path);
          return url ? (
            <a key={img.id} href={url} target="_blank" rel="noreferrer" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Print ${i + 1} da ocorrência`} className="h-28 w-auto rounded-xl object-cover" />
            </a>
          ) : (
            <span key={img.id} className="flex h-28 w-24 shrink-0 items-center justify-center rounded-xl bg-uva p-2 text-center text-xs text-texto-3">
              Print apagado após 90 dias
            </span>
          );
        })}
      </div>

      {c.context ? (
        <Panel>
          <h3 className="mb-1 text-sm font-bold text-texto-2">Contexto</h3>
          <p className="whitespace-pre-line">{c.context}</p>
        </Panel>
      ) : null}

      {decided ? (
        <Panel className="flex flex-col gap-1 border border-mar/40">
          <strong className="text-mar">Decisão registrada</strong>
          <span>
            {CASE_ACTION_LABEL[c.decision_action!]}
            {c.decision_mute_minutes ? ` de ${formatMinutes(c.decision_mute_minutes)}` : ""}
            {c.escalated_to ? ` para ${ESCALATION_LABEL[c.escalated_to]}` : ""}
          </span>
          <span className="text-sm text-texto-2">
            Por {c.decider?.nickname ?? "—"} {c.decided_at ? dateTime(c.decided_at) : ""}
            {c.followed_ai === null ? "" : c.followed_ai ? " · seguiu a sugestão da IA" : " · não seguiu a sugestão da IA"}
          </span>
          {c.decision_note ? <p className="whitespace-pre-line text-sm">{c.decision_note}</p> : null}
        </Panel>
      ) : null}

      {blockedByConflict ? (
        <Panel className="flex flex-col gap-3 border border-sol">
          <strong>Este caso não deve ser decidido por você. Passe para um tier acima.</strong>
          <p className="text-sm text-texto-2">Ele envolve você, um amigo ou parente, então o app não sugere punição.</p>
        </Panel>
      ) : a ? (
        <AnalysisView a={a} />
      ) : (
        <Panel className="flex flex-col gap-3">
          <strong>A IA não analisou este caso. Os prints ficaram salvos no caso.</strong>
          {c.ai_error || ia === "falhou" ? <p className="text-sm text-texto-3">Motivo: {c.ai_error ?? "falha na análise"}</p> : null}
          {!archived && live.length ? <RetryButton caseId={c.id} /> : null}
        </Panel>
      )}

      {!archived ? (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 sm:bottom-[calc(5rem+env(safe-area-inset-bottom))] bg-noite/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-[480px] flex-col gap-2">
            {!decided ? <p className="text-center text-sm text-texto-2">A decisão é sua. Isto é uma sugestão.</p> : null}
            <div className="flex gap-2">
              <DecideButton
                caseId={c.id}
                tier={profile.server_mod_tier!}
                muteLimit={tierMuteLimit(profile.server_mod_tier)}
                onlyEscalate={blockedByConflict}
                hasAI={Boolean(a)}
                suggestion={a ? { action: a.acao_sugerida, mute: a.mute_minutos, escalateTo: a.escalar_para } : null}
                label={decided ? "Mudar decisão" : blockedByConflict ? "Registrar como escalado" : a ? "Registrar decisão" : "Decidir sem a IA"}
              />
              {decided ? <ArchiveButton caseId={c.id} /> : null}
            </div>
          </div>
        </div>
      ) : (
        <Notice>Este caso está arquivado.</Notice>
      )}
    </div>
  );
}

function AnalysisView({ a }: { a: Analise }) {
  const g = GRAVIDADE[a.gravidade];
  return (
    <section className="flex flex-col gap-3" aria-label="Análise da IA">
      <Panel className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold">Gravidade</h3>
          <Badge color={g.color}>{g.label}</Badge>
        </div>
        <Block title="O que o print mostra">
          <p className="whitespace-pre-line">{a.fatos}</p>
        </Block>
        <Block title="Regras envolvidas">
          {a.regras.length ? (
            <ul className="flex flex-col gap-1.5">
              {a.regras.map((r, i) => (
                <li key={i}>
                  <strong>{r.numero}</strong> <span className="text-texto-2">{r.trecho}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-texto-2">Nenhuma violação clara.</p>
          )}
        </Block>
      </Panel>

      <Panel className="flex flex-col gap-2">
        <h3 className="text-sm font-bold text-texto-2">O que você pode fazer</h3>
        <p className="font-display text-[24px] leading-tight text-sol">
          {a.acao_sugerida === "ESCALAR" && a.escalar_para
            ? `Escalar para ${ESCALATION_LABEL[a.escalar_para]}`
            : ACAO_LABEL[a.acao_sugerida] + (a.acao_sugerida === "MUTE" && a.mute_minutos ? ` de ${formatMinutes(a.mute_minutos)}` : "")}
        </p>
        <p className="text-sm text-texto-2">{a.justificativa_acao}</p>
      </Panel>

      {a.escalar ? (
        <Panel className="flex flex-col gap-1 border-2 border-sol">
          <h3 className="font-bold text-sol">Escalar{a.escalar_para ? ` para ${ESCALATION_LABEL[a.escalar_para]}` : ""}</h3>
          {a.motivo_escalar ? <p>{a.motivo_escalar}</p> : null}
        </Panel>
      ) : null}

      {a.conferir_antes.length ? (
        <Panel className="flex flex-col gap-2">
          <h3 className="font-bold">Antes de decidir, confira</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-texto-2">
            {a.conferir_antes.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <CopyBlock title="Mensagem para o jogador" text={a.mensagem_jogador} />
      <CopyBlock title="Registro para o canal de provas" text={a.registro_provas} />

      <p className="text-sm text-texto-2">
        Confiança {CONFIANCA_LABEL[a.confianca]}
        {a.motivo_confianca ? `: ${a.motivo_confianca}` : "."}
      </p>
    </section>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-bold text-texto-2">{title}</h3>
      {children}
    </div>
  );
}
