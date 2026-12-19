import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { SectionTitle } from "@/components/ui";
import { parseRules } from "@/lib/blackjack/engine";
import type { SeasonInfo, Standings } from "@/lib/blackjack/league";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { EventTabs } from "../../event-tabs";
import { BjNav } from "../bj-nav";
import { AuditList, CategoriesForm, ConfigForm, Economy, SeasonForm, SeasonList, SeasonOps, type Overview } from "./admin-client";

export const metadata: Metadata = { title: "Admin da Liga" };

/** Administração da Liga (Líder, Admin e Moderador SC; o banco confere). */
export default async function LigaAdminPage({ searchParams }: PageProps<"/eventos/blackjack/admin">) {
  await requireMember();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("league_admin_overview");
  if (error || !data) redirect("/eventos/blackjack");
  const ov = data as Overview;
  const { t } = await searchParams;
  const focus: SeasonInfo | undefined =
    ov.seasons.find((s) => s.id === t) ??
    ov.seasons.find((s) => s.status === "ACTIVE" || s.status === "REVIEW") ??
    ov.seasons.find((s) => s.status === "SETTLED");
  const preview = focus ? ((await supabase.rpc("league_settlement_preview", { p_season: focus.id })).data as (Standings & { rewards: Reward[] }) | null) : null;

  return (
    <>
      <TopBar title="Admin da Liga" />
      <EventTabs active="blackjack" />
      <BjNav active="admin" league admin />
      <SectionTitle>Lançamento e regras</SectionTitle>
      <ConfigForm config={ov.config} rules={parseRules(ov.config.rules)} />
      <SectionTitle>Temporadas</SectionTitle>
      <SeasonForm defaultTz={ov.config.timezone} />
      <SeasonList seasons={ov.seasons} focus={focus?.id} />
      {focus && preview ? <SeasonOps season={focus} preview={preview} /> : null}
      <SectionTitle>Pontuação por categoria</SectionTitle>
      <CategoriesForm categories={ov.categories} />
      <SectionTitle>Economia</SectionTitle>
      <Economy e={ov.economy} />
      <SectionTitle>Auditoria</SectionTitle>
      <AuditList items={ov.audit} />
    </>
  );
}

type Reward = { id: string; category: string; user_id: string; nickname: string; amount: number; at: string };
