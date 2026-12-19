import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Empty, Panel, RoleBadge } from "@/components/ui";
import { requireMember } from "@/lib/session";
import { BLACKJACK_TEAM_LIMIT } from "@/lib/event-modules";
import { createClient } from "@/lib/supabase/server";
import { isStaffProfile, type Role } from "@/lib/types";
import { pct, SEASON_STATUS, num, seasonTime, type LeagueHome, type Standings } from "@/lib/blackjack/league";
import { EventTabs } from "../event-tabs";
import { BjNav, PreviewBanner } from "./bj-nav";
import { loadLeague } from "./league-data";

export const metadata: Metadata = { title: "BlackJack" };

type Member = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role };

/** BlackJack (Eventos 2.0): a equipe da pessoa e quem joga nela. Quem define a equipe é a staff (RN15). */
export default async function BlackJackPage() {
  const profile = await requireMember();
  const staff = isStaffProfile(profile);
  const supabase = await createClient();
  const groupId = profile.blackjack_group_id;
  const [league, { data: members }, { data: groups }] = await Promise.all([
    loadLeague(),
    groupId
      ? supabase
          .from("users")
          .select("id, username, nickname, avatar_url, role")
          .eq("blackjack_group_id", groupId)
          .eq("is_active", true)
          .not("role", "in", "(WAITLIST,ALLY)")
          .order("nickname")
      : Promise.resolve({ data: [] as Member[] }),
    supabase.from("blackjack_groups").select("id").limit(1),
  ]);
  const list = (members ?? []) as Member[];
  const seasonLive = league.visible && league.season && league.season.status !== "SCHEDULED";
  const ranking = seasonLive ? ((await supabase.rpc("league_ranking")).data as Standings | null) : null;
  const contrib = new Map((ranking?.members ?? []).map((m) => [m.user_id, m]));

  return (
    <>
      <TopBar title="BlackJack" />
      <EventTabs active="blackjack" />
      <BjNav active="equipe" league={league.visible} admin={league.is_admin} />
      {league.visible ? <PreviewBanner enabled={league.enabled} /> : null}
      {league.visible ? <LeagueCard league={league} /> : null}

      {staff ? (
        <Link
          href="/eventos/blackjack/gerenciar"
          className="flex items-center justify-between rounded-2xl bg-roxo px-4 py-3 font-bold text-white no-underline"
        >
          Gerenciar equipes <span aria-hidden>›</span>
        </Link>
      ) : null}

      {groupId && profile.group_name ? (
        <Panel className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="flex flex-col">
              <span className="text-sm text-texto-2">Sua equipe</span>
              <strong className="font-display text-2xl">{profile.group_name}</strong>
            </span>
            <span className="text-sm text-texto-2">
              {list.length} de {BLACKJACK_TEAM_LIMIT} integrantes
            </span>
          </div>
          <ul className="flex flex-col">
            {list.map((m) => (
              <li key={m.id}>
                <Link href={`/social/perfil/${m.username}`} className="flex items-center gap-3 border-b border-uva-clara py-2.5 text-texto no-underline last:border-0">
                  <Avatar name={m.nickname} url={m.avatar_url} role={m.role} size={40} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2">
                      <strong className="truncate">{m.nickname}</strong>
                      {m.id === profile.id ? <span className="text-xs text-texto-3">(você)</span> : null}
                    </span>
                    {contrib.has(m.id) ? (
                      <span className="text-xs text-texto-3">
                        {contrib.get(m.id)!.points} pts na temporada · {contrib.get(m.id)!.days} dia(s) · acerto {pct(contrib.get(m.id)!.accuracy)}
                      </span>
                    ) : null}
                  </span>
                  <RoleBadge role={m.role} />
                </Link>
              </li>
            ))}
          </ul>
          {seasonLive && league.me && !league.me.in_roster ? (
            <p className="text-xs text-texto-3">Você não estava numa equipe quando a temporada começou: joga os desafios como treino e entra no roster da próxima.</p>
          ) : null}
          {seasonLive && league.me?.in_roster && league.me.group_id !== groupId ? (
            <p className="text-xs text-texto-3">
              Nesta temporada você pontua pela {league.me.group_name} (roster congelado no início). A equipe nova vale a partir da próxima.
            </p>
          ) : null}
        </Panel>
      ) : (
        <Empty>
          Você ainda está sem equipe. Quem monta as equipes do BlackJack é a staff
          {(groups ?? []).length ? "; quando te colocarem numa, ela aparece aqui." : ", e ainda não há equipes cadastradas."}
        </Empty>
      )}
    </>
  );
}

/** Resumo da Liga no topo do BlackJack: temporada, posição da equipe e desafios do dia. */
function LeagueCard({ league }: { league: LeagueHome }) {
  const s = league.season;
  if (!s) {
    return (
      <Panel className="flex flex-col gap-2 bg-gradient-to-br from-roxo/40 to-uva">
        <strong className="font-display text-xl">Liga BlackJack Bræts</strong>
        <p className="text-sm text-texto-2">Nenhuma temporada agendada ainda. Enquanto isso, treine nos desafios e no Assistente.</p>
        <Link href="/eventos/blackjack/treino" className="self-start font-bold">Treinar agora ›</Link>
      </Panel>
    );
  }
  const st = SEASON_STATUS[s.status];
  const team = league.team;
  return (
    <Link href="/eventos/blackjack/liga" className="flex flex-col gap-3 rounded-3xl bg-gradient-to-br from-roxo/50 via-uva to-uva p-5 text-texto! no-underline ring-1 ring-lilas/20">
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm text-texto-2">Liga BlackJack · {s.name}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${st.tone}`}>{st.label}</span>
      </span>
      {team && team.position ? (
        <span className="flex items-end justify-between gap-3">
          <span className="flex flex-col">
            <span className="text-sm text-texto-2">{team.name}</span>
            <strong className="font-display text-4xl leading-none text-sol">{team.position}º</strong>
          </span>
          <span className="text-right text-sm text-texto-2">
            índice <strong className="text-texto">{num(team.index)}</strong>
            <br />
            você: <strong className="text-texto">{league.me?.points ?? 0} pts</strong>
          </span>
        </span>
      ) : (
        <span className="text-sm text-texto-2">
          {s.status === "SCHEDULED" ? `Começa ${seasonTime(s.starts_at, s.timezone)}.` : team ? "Sua equipe ainda não tem o mínimo de integrantes para classificar." : "Veja a classificação das equipes."}
        </span>
      )}
      {s.status === "ACTIVE" ? (
        <span className="flex flex-wrap gap-2 text-xs">
          <Chip ok={!!league.daily?.passed} label="Desafio diário" />
          <Chip ok={!!league.strategy?.passed} label="Estratégia" />
          <Chip ok={(league.sim_correct_today ?? 0) >= 10} label={`Simulador ${Math.min(league.sim_correct_today ?? 0, 10)}/10`} />
        </span>
      ) : null}
    </Link>
  );
}

function Chip({ ok, label }: { ok: boolean; label: string }) {
  return <span className={`rounded-full px-2.5 py-1 font-bold ${ok ? "bg-sol text-tinta" : "bg-uva-clara text-texto-2"}`}>{ok ? "✓ " : ""}{label}</span>;
}
