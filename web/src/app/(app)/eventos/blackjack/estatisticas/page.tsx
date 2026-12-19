import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Empty, Panel, SectionTitle } from "@/components/ui";
import { pct, SEASON_STATUS, type SeasonStatus } from "@/lib/blackjack/league";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { EventTabs } from "../../event-tabs";
import { BjNav, PreviewBanner } from "../bj-nav";
import { loadLeague } from "../league-data";

export const metadata: Metadata = { title: "Estatísticas BlackJack" };

type KindStats = { done: number; passed: number; expired: number; correct: number; answered: number };
type Stats = {
  by_kind: Partial<Record<"DAILY" | "STRATEGY" | "SIMULATOR", KindStats>>;
  recent: { kind: string; day: string; status: string; correct: number | null; total: number; passed: boolean | null; at: string }[];
  seasons: { id: string; name: string; status: SeasonStatus; team: string; points: number; position: number | null; prize: number }[];
  prizes_total: number;
  assistant: { rounds: number; wins: number; losses: number; pushes: number; blackjacks: number; surrenders: number };
};

const KIND: Record<string, string> = { DAILY: "Diário", STRATEGY: "Estratégia", SIMULATOR: "Simulador" };

/** Estatísticas pessoais (desafios validados, temporadas, prêmios) e do Assistente (autodeclaradas). */
export default async function EstatisticasPage() {
  await requireMember();
  const league = await loadLeague();
  if (!league.visible) redirect("/eventos/blackjack");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("league_my_stats");
  const st = data as Stats | null;
  const all = Object.values(st?.by_kind ?? {}) as KindStats[];
  const correct = all.reduce((a, k) => a + Number(k.correct), 0);
  const answered = all.reduce((a, k) => a + Number(k.answered), 0);
  const as = st?.assistant;

  return (
    <>
      <TopBar title="Estatísticas" />
      <EventTabs active="blackjack" />
      <BjNav active="estatisticas" league admin={league.is_admin} />
      <PreviewBanner enabled={league.enabled} />
      {error || !st ? (
        <Empty>Não foi possível carregar suas estatísticas agora.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Tile label="Acerto geral" value={pct(answered ? correct / answered : 0)} />
            <Tile label="Respostas" value={String(answered)} />
            <Tile label="Prêmios" value={String(st.prizes_total)} gold />
          </div>

          <SectionTitle>Desafios</SectionTitle>
          <Panel className="flex flex-col gap-2">
            {(["DAILY", "STRATEGY", "SIMULATOR"] as const).map((k) => {
              const x = st.by_kind[k];
              const acc = x && Number(x.answered) ? Number(x.correct) / Number(x.answered) : 0;
              return (
                <div key={k} className="flex flex-col gap-1">
                  <span className="flex justify-between text-sm">
                    <strong>{KIND[k]}</strong>
                    <span className="text-texto-2">
                      {x?.passed ?? 0} aprovado(s) · {x?.done ?? 0} feito(s) · acerto {pct(acc)}
                    </span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-uva-clara">
                    <span className="block h-full rounded-full bg-gradient-to-r from-roxo to-lilas" style={{ width: pct(acc) }} />
                  </span>
                </div>
              );
            })}
          </Panel>

          <SectionTitle>Temporadas</SectionTitle>
          {st.seasons.length ? (
            <ul className="flex flex-col gap-2">
              {st.seasons.map((s) => (
                <li key={s.id}>
                  <Link href={`/eventos/blackjack/liga?t=${s.id}`} className="flex items-center gap-3 rounded-2xl bg-uva p-3 text-texto! no-underline">
                    <span className="flex flex-1 flex-col">
                      <strong>{s.name}</strong>
                      <span className="text-xs text-texto-3">
                        {s.team} · {SEASON_STATUS[s.status].label}
                        {s.position ? ` · ${s.position}º lugar` : ""}
                      </span>
                    </span>
                    <span className="text-right text-sm">
                      <strong className="block">{s.points} pts</strong>
                      {s.prize ? <span className="text-xs text-sol">+{s.prize} na carteira</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Você ainda não participou de nenhuma temporada.</Empty>
          )}

          <SectionTitle>Assistente (autodeclarado)</SectionTitle>
          <Panel className="flex flex-col gap-2">
            {as && as.rounds ? (
              <div className="grid grid-cols-5 gap-1 text-center text-sm">
                {[
                  ["Vitórias", as.wins],
                  ["BJ", as.blackjacks],
                  ["Empates", as.pushes],
                  ["Derrotas", as.losses],
                  ["Desist.", as.surrenders],
                ].map(([l, v]) => (
                  <span key={l} className="rounded-xl bg-uva-clara py-2">
                    <strong className="block font-display text-xl">{v}</strong>
                    <span className="text-[11px] text-texto-3">{l}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-texto-2">Nenhuma rodada marcada no Assistente.</p>
            )}
            <p className="text-xs text-texto-3">Marcado pela própria pessoa: não vale ponto da Liga nem saldo.</p>
          </Panel>

          <SectionTitle>Últimos desafios</SectionTitle>
          {st.recent.length ? (
            <ul className="flex flex-col rounded-2xl bg-uva px-4">
              {st.recent.map((r, i) => (
                <li key={i} className="flex items-center justify-between border-b border-uva-clara py-2 text-sm last:border-0">
                  <span>
                    {KIND[r.kind]} · {new Date(r.day + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
                  </span>
                  <span className={r.passed ? "font-bold text-sol" : "text-texto-3"}>
                    {r.status === "EXPIRED" ? "tempo esgotado" : `${r.correct}/${r.total}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              Nenhum desafio ainda. <Link href="/eventos/blackjack/treino">Começar agora</Link>
            </Empty>
          )}
        </>
      )}
    </>
  );
}

function Tile({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <Panel className="flex flex-col p-4">
      <span className="text-xs text-texto-2">{label}</span>
      <strong className={`font-display text-2xl tabular ${gold ? "text-sol" : ""}`}>{value}</strong>
    </Panel>
  );
}
