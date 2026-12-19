import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { parseRules } from "@/lib/blackjack/engine";
import { requireMember } from "@/lib/session";
import { EventTabs } from "../../event-tabs";
import { BjNav, PreviewBanner } from "../bj-nav";
import { loadLeague } from "../league-data";
import { Assistant } from "./assistant";

export const metadata: Metadata = { title: "Assistente BlackJack" };

/** Assistente: calculadora da mão (no aparelho) e orientação conforme as regras configuradas. */
export default async function AssistentePage() {
  await requireMember();
  const league = await loadLeague();
  if (!league.visible) redirect("/eventos/blackjack");
  return (
    <>
      <TopBar title="Assistente" />
      <EventTabs active="blackjack" />
      <BjNav active="assistente" league admin={league.is_admin} />
      <PreviewBanner enabled={league.enabled} />
      <Assistant rules={parseRules(league.rules)} liveTips={league.live_tips} />
    </>
  );
}
