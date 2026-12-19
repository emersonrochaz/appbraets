import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BoxTrail } from "@/components/box-trail";
import { Countdown } from "@/components/countdown";
import { LiveRefresh } from "@/components/live-refresh";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Panel, RoleBadge } from "@/components/ui";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { isStaffProfile } from "@/lib/types";
import { GemsForm } from "./gems-form";
import type { LeagueHome } from "@/lib/blackjack/league";
import { HubCheckin, HubSection, RetryCard, type HubSummary } from "./hub-client";
import { FamilyStat, Missions, Shortcuts, Wallet } from "./hub-parts";
import { EventsSection, FeedStripSection, HighlightsSection, SectionSkeleton, TeamSection } from "./sections";

export const metadata: Metadata = { title: "Início" };

type Stats = { active_members: number; allies?: number; waitlist: number; boxes_found: number; cycle_started_at: string; next_cycle_at: string };

/** Saudação pelo horário de Brasília. */
function greeting() {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h >= 5 && h < 12 ? "Bom dia" : h >= 12 && h < 18 ? "Boa tarde" : "Boa noite";
}

/**
 * Bræts Hub 2.0: cabeçalho e carteira, check-in e ciclo chegam primeiro; eventos, equipe, feed e
 * destaques carregam cada um por conta própria (com esqueleto), sem segurar a tela.
 */
export default async function InicioPage() {
  const profile = await requireMember();
  const supabase = await createClient();
  const [{ data: stats, error: statsError }, { data: summaryData, error: summaryError }, { data: leagueData }] = await Promise.all([
    supabase.rpc("home_stats"),
    supabase.rpc("hub_summary"),
    supabase.rpc("league_home"),
  ]);
  const league = (leagueData as LeagueHome | null)?.visible ? (leagueData as LeagueHome) : null;
  const s = stats as Stats | null;
  const summary = summaryError ? null : (summaryData as HubSummary | null);
  const morning = s ? new Date(s.cycle_started_at).getUTCHours() === 12 : false;
  const pct = s ? Math.round((s.boxes_found / 20) * 100) : 0;
  const staff = isStaffProfile(profile);

  return (
    <>
      <LiveRefresh tables={["cycle_boxes", "events", "event_attendances"]} />
      <TopBar title={`${greeting()}, ${profile.nickname.split(" ")[0]}`} />

      {/* Cabeçalho e carteira */}
      <section aria-label="Sua carteira" className="flex flex-col gap-3 rounded-3xl bg-gradient-to-br from-roxo/45 via-uva to-uva p-4">
        <div className="flex items-center gap-3">
          <Link href="/social/eu" aria-label="Meu perfil" className="rounded-full">
            <Avatar name={profile.nickname} url={profile.avatar_url} role={profile.role} size={52} />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <strong className="w-full truncate text-lg leading-tight">{profile.nickname}</strong>
            <RoleBadge role={profile.role} />
          </div>
          {staff ? (
            <Link href="/admin" className="flex min-h-11 items-center rounded-full bg-uva-clara px-3 text-sm font-bold text-texto! no-underline">
              <span aria-hidden className="mr-1">🛡️</span>Painel
            </Link>
          ) : null}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Wallet label="Pontos" href="/inicio/carteira" value={profile.checkin_points} />
          <Wallet label="Gemas" value={profile.gems_count} warn={profile.gems_count < 200} />
          <Wallet
            label="Ranking BOX"
            href="/inicio/ranking"
            value={summary === null ? "—" : summary.box_rank ? `${summary.box_rank.position}º` : "—"}
            hint={summary?.box_rank ? `${summary.box_rank.found} no mês` : summary ? "sem boxes no mês" : "indisponível"}
          />
        </div>
        <GemsForm initial={profile.gems_count} compact />
      </section>

      <HubCheckin nextAt={profile.next_checkin_at} summary={summary} />

      {/* Ciclo de coleta */}
      {s ? (
        <Panel className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <span className="font-bold">Ciclo da {morning ? "manhã" : "noite"}</span>
            <span className="text-sm text-texto-2">Vira às {morning ? "21h" : "9h"}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className={`font-display text-5xl leading-none tabular ${s.boxes_found === 20 ? "text-sol" : "text-texto"}`}>
              {s.boxes_found} <span className="text-2xl text-texto-2">de 20</span>
            </span>
            <span className="text-right text-sm text-texto-2">
              {pct}% · faltam <Countdown to={s.next_cycle_at} />
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Progresso do ciclo"
            aria-valuemin={0}
            aria-valuemax={20}
            aria-valuenow={s.boxes_found}
            className="h-2 overflow-hidden rounded-full bg-uva-clara"
          >
            <span className={`block h-full rounded-full ${s.boxes_found === 20 ? "bg-sol" : "bg-mar"}`} style={{ width: `${pct}%` }} />
          </div>
          <BoxTrail found={s.boxes_found} />
          <Link href="/box" className="flex min-h-11 items-center self-start font-bold">
            {s.boxes_found === 20 ? "Ciclo completo! Ver o mapa" : "Abrir o mapa e marcar um box"}
          </Link>
        </Panel>
      ) : statsError ? (
        <RetryCard what="o ciclo do BOX" />
      ) : null}

      <Shortcuts />

      <Suspense fallback={<SectionSkeleton title="os eventos" tall />}>
        <EventsSection profile={profile} />
      </Suspense>

      <Suspense fallback={<SectionSkeleton title="a sua equipe" />}>
        <TeamSection profile={profile} league={league} />
      </Suspense>

      <HubSection id="missoes" title="Missões de hoje">
        {summary ? (
          <Missions summary={summary} league={league} />
        ) : (
          <RetryCard what="as missões" />
        )}
      </HubSection>

      <Suspense fallback={<SectionSkeleton title="o feed" tall />}>
        <FeedStripSection />
      </Suspense>

      <Suspense fallback={<SectionSkeleton title="os destaques" />}>
        <HighlightsSection />
      </Suspense>

      {/* Família em números (dados reais do home_stats) */}
      {s ? (
        <HubSection id="familia" title="Família em números">
          <div className="grid grid-cols-3 gap-2 text-center">
            <FamilyStat label={s.active_members === 1 ? "membro" : "membros"} value={s.active_members} />
            <FamilyStat label={s.allies === 1 ? "aliado" : "aliados"} value={s.allies ?? 0} />
            <FamilyStat label="na Lista de Espera" value={s.waitlist} />
          </div>
        </HubSection>
      ) : statsError ? (
        <RetryCard what="os números da família" />
      ) : null}
    </>
  );
}

