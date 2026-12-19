import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Empty, Panel, SectionTitle } from "@/components/ui";
import {
  CATEGORY_ORDER,
  num,
  pct,
  SEASON_STATUS,
  seasonTime,
  type Category,
  type Standings,
} from "@/lib/blackjack/league";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";
import { EventTabs } from "../../event-tabs";
import { BjNav, PreviewBanner } from "../bj-nav";
import { loadLeague } from "../league-data";
import { Countdown } from "./countdown";

export const metadata: Metadata = { title: "Liga BlackJack" };

const MEDAL = ["🥇", "🥈", "🥉"];

/** Liga: temporada, classificação (total bruto e índice normalizado), MVP, regras e prêmios. */
export default async function LigaPage({ searchParams }: PageProps<"/eventos/blackjack/liga">) {
  await requireMember();
  const league = await loadLeague();
  if (!league.visible) redirect("/eventos/blackjack");
  const { t } = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("league_ranking", typeof t === "string" ? { p_season: t } : {});
  const r = (data ?? { season: null, teams: [], members: [] }) as Standings;
  const s = r.season;
  const cats = league.categories ?? {};
  const myTeam = league.me?.group_id;

  return (
    <>
      <TopBar title="Liga BlackJack" />
      <EventTabs active="blackjack" />
      <BjNav active="liga" league admin={league.is_admin} />
      <PreviewBanner enabled={league.enabled} />
      {error ? <Empty>Não foi possível carregar a classificação. Tente de novo em instantes.</Empty> : null}

      {s ? (
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-roxo via-[#4c1d95] to-uva p-5 ring-1 ring-lilas/30">
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-8 text-[120px] leading-none opacity-15">♠</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${SEASON_STATUS[s.status].tone}`}>{SEASON_STATUS[s.status].label}</span>
          <h2 className="mt-2 font-display text-3xl leading-tight">{s.name}</h2>
          <p className="text-sm text-white/80">
            {seasonTime(s.starts_at, s.timezone)} até {seasonTime(s.ends_at, s.timezone)}
          </p>
          {s.status === "ACTIVE" ? <Countdown to={s.ends_at} label="Fecha em" /> : null}
          {s.status === "SCHEDULED" ? <Countdown to={s.starts_at} label="Começa em" /> : null}
          {s.status === "REVIEW" ? <p className="mt-2 text-sm text-sol">Fechada: a administração confere o resultado antes de pagar os prêmios.</p> : null}
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {[
              ["1º", s.prize_first],
              ["2º", s.prize_second],
              ["3º", s.prize_third],
              ["MVP", s.prize_mvp],
            ].map(([k, v]) => (
              <span key={k} className="rounded-2xl bg-black/25 px-1 py-2">
                <span className="block text-xs text-white/70">{k}</span>
                <strong className="font-display text-xl text-sol">{v}</strong>
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-white/70">Pontos Bræts para a carteira. O prêmio da equipe é um pote dividido entre os integrantes elegíveis.</p>
        </section>
      ) : (
        <Empty>Ainda não há temporada. Quando a administração agendar uma, ela aparece aqui.</Empty>
      )}

      {r.seasons && r.seasons.length > 1 ? (
        <nav aria-label="Temporadas" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex w-max gap-2 text-sm">
            {r.seasons.map((x) => (
              <li key={x.id}>
                <Link
                  href={`/eventos/blackjack/liga?t=${x.id}`}
                  className={`block rounded-full px-3 py-1.5 font-bold no-underline ${x.id === s?.id ? "bg-lilas text-tinta!" : "bg-uva text-texto-2!"}`}
                >
                  {x.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {s && s.status !== "SCHEDULED" ? (
        <>
          <SectionTitle>Classificação das equipes</SectionTitle>
          {r.teams.length ? (
            <ol className="flex flex-col gap-2">
              {r.teams.map((tm) => (
                <li
                  key={tm.group_id}
                  className={`flex flex-col gap-2 rounded-2xl p-4 ${tm.group_id === myTeam ? "bg-roxo/30 ring-2 ring-lilas" : "bg-uva"} ${tm.eligible ? "" : "opacity-70"}`}
                >
                  <span className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-uva-clara font-display text-lg">
                      {tm.position && tm.position <= 3 && tm.index > 0 ? MEDAL[tm.position - 1] : (tm.position ?? "–")}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <strong className="truncate">
                        {tm.name}
                        {tm.group_id === myTeam ? <span className="ml-1 text-xs font-normal text-lilas">(sua equipe)</span> : null}
                      </strong>
                      <span className="text-xs text-texto-3">
                        {tm.roster_size} no roster · total bruto {tm.raw_total} · bônus {tm.bonus}
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <strong className="font-display text-2xl leading-none text-sol tabular">{num(tm.index)}</strong>
                      <span className="text-[11px] text-texto-3">índice</span>
                    </span>
                  </span>
                  <span className="flex gap-3 text-xs text-texto-2">
                    <span>Conclusão {pct(tm.completion)}</span>
                    <span>Acerto {pct(tm.accuracy)}</span>
                    {tm.draw ? <span>Sorteio nº {tm.draw}</span> : null}
                    {!tm.eligible ? <span className="text-coral">Abaixo do mínimo de integrantes</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Nenhuma equipe entrou no roster desta temporada.</Empty>
          )}

          <SectionTitle>Destaques individuais</SectionTitle>
          {r.mvp ? (
            <Panel className="flex items-center gap-3 bg-gradient-to-r from-sol/20 to-uva">
              <span aria-hidden className="text-3xl">💎</span>
              <Avatar name={r.mvp.nickname} url={r.mvp.avatar_url} role={r.mvp.role as Role} size={44} />
              <span className="flex flex-1 flex-col">
                <span className="text-xs text-texto-2">MVP {s.status === "SETTLED" ? "da temporada" : "até agora"}</span>
                <strong>{r.mvp.nickname}</strong>
              </span>
              <strong className="font-display text-2xl text-sol">{r.mvp.points}</strong>
            </Panel>
          ) : null}
          <ol className="flex flex-col rounded-2xl bg-uva px-4">
            {r.members.filter((m) => m.points > 0).slice(0, 10).map((m, i) => (
              <li key={m.user_id} className="flex items-center gap-3 border-b border-uva-clara py-2.5 last:border-0">
                <span className="w-5 text-center text-sm text-texto-3">{i + 1}</span>
                <Avatar name={m.nickname} url={m.avatar_url} role={m.role as Role} size={34} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate text-sm">{m.nickname}</strong>
                  <span className="text-xs text-texto-3">
                    {m.days} dia(s) · acerto {pct(m.accuracy)} {m.eligible ? "· elegível" : ""}
                  </span>
                </span>
                <strong className="tabular">{m.points}</strong>
              </li>
            ))}
            {!r.members.some((m) => m.points > 0) ? <li className="py-3 text-sm text-texto-3">Ninguém pontuou ainda.</li> : null}
          </ol>
        </>
      ) : null}

      <details className="rounded-2xl bg-uva p-4">
        <summary className="cursor-pointer font-bold">Regras e pontuação</summary>
        <div className="mt-3 flex flex-col gap-3 text-sm text-texto-2">
          <table className="w-full text-left">
            <thead className="text-xs text-texto-3">
              <tr>
                <th className="py-1 font-normal">Atividade validada</th>
                <th className="py-1 text-right font-normal">Pontos</th>
                <th className="py-1 text-right font-normal">Limite</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORY_ORDER.filter((c) => cats[c]).map((c) => {
                const k = cats[c] as Category;
                return (
                  <tr key={c} className={`border-t border-uva-clara ${k.active ? "" : "line-through opacity-60"}`}>
                    <td className="py-1.5 pr-2 text-texto">{k.label}</td>
                    <td className="py-1.5 text-right font-bold text-sol">{k.points}</td>
                    <td className="py-1.5 text-right">
                      {k.max}/{k.period === "DAY" ? "dia" : "semana"}
                      {k.scope === "TEAM" ? "/equipe" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            Os desafios são grátis, sem aposta, e conferidos no servidor. Nada aqui premia aposta, fichas gastas, dinheiro real ou
            resultado de partida declarado pela própria pessoa.
          </p>
          <p>
            <strong className="text-texto">Justiça entre equipes:</strong> o roster é congelado quando a temporada começa. O índice é a
            média dos pontos individuais do roster (quem ficou parado também conta no divisor) mais os bônus coletivos. Trocar de equipe
            no meio da temporada não leva pontos. Equipe com menos de {s?.min_team_size ?? 2} integrantes não classifica.
          </p>
          <p>
            <strong className="text-texto">Desempate:</strong> maior taxa de conclusão dos desafios, depois maior acerto, depois sorteio
            auditado pela administração. O MVP é a maior pontuação individual, com os mesmos critérios.
          </p>
          <p>
            <strong className="text-texto">Prêmio:</strong> é elegível quem está no roster e concluiu desafios em pelo menos{" "}
            {s?.eligibility_min_days ?? 2} dias diferentes. O pote da equipe é dividido em partes inteiras; a sobra vai, 1 ponto por
            pessoa, pela ordem fixa do cadastro. Sem elegível, o pote não é pago nem redistribuído. O MVP também recebe a parte da equipe.
            Pontos competitivos nunca viram saldo: só o prêmio aprovado entra na carteira.
          </p>
        </div>
      </details>
    </>
  );
}
