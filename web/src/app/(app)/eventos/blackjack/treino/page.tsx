import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { parseRules } from "@/lib/blackjack/engine";
import { requireMember } from "@/lib/session";
import { EventTabs } from "../../event-tabs";
import { BjNav, PreviewBanner } from "../bj-nav";
import { loadLeague } from "../league-data";
import { Trainer } from "./trainer";

export const metadata: Metadata = { title: "Desafios BlackJack" };

/** Desafios grátis validados no servidor: diário, estratégia e simulador de decisões. */
export default async function TreinoPage() {
  await requireMember();
  const league = await loadLeague();
  if (!league.visible) redirect("/eventos/blackjack");
  const cats = league.categories ?? {};
  const active = league.season?.status === "ACTIVE";
  return (
    <>
      <TopBar title="Desafios" />
      <EventTabs active="blackjack" />
      <BjNav active="treino" league admin={league.is_admin} />
      <PreviewBanner enabled={league.enabled} />
      <Trainer
        scoring={active && !!league.me?.in_roster}
        seasonActive={active}
        rules={parseRules(league.rules)}
        mins={{ daily: league.daily_min ?? 3, strategy: league.strategy_min ?? 8 }}
        today={{
          daily: league.daily ?? null,
          strategy: league.strategy ?? null,
          simCorrect: league.sim_correct_today ?? 0,
          simPoints: league.sim_points_today ?? 0,
        }}
        points={{
          daily: cats.DAILY_CHALLENGE?.points ?? 10,
          strategy: cats.STRATEGY_CHALLENGE?.points ?? 30,
          sim: cats.SIMULATOR_DECISION?.points ?? 5,
          simMax: cats.SIMULATOR_DECISION?.max ?? 10,
        }}
      />
    </>
  );
}
