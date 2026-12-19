import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Notice } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { GroupsEditor } from "../../../admin/admin-client";
import { EventTabs } from "../../event-tabs";
import { loadLeague } from "../league-data";
import { ChangeLog, Planner } from "./planner";

export const metadata: Metadata = { title: "Gerenciar equipes" };

/** Gerenciar equipes BlackJack (staff): planejamento em lote + funções que já existiam. */
export default async function GerenciarPage() {
  await requireStaff();
  const supabase = await createClient();
  const [league, { data: groups }, { data: users }] = await Promise.all([
    loadLeague(),
    supabase.from("blackjack_groups").select("id, name").order("name"),
    supabase.from("users").select("blackjack_group_id").not("blackjack_group_id", "is", null).not("role", "in", "(WAITLIST,ALLY)"),
  ]);
  const count = new Map<string, number>();
  for (const u of users ?? []) count.set(u.blackjack_group_id as string, (count.get(u.blackjack_group_id as string) ?? 0) + 1);

  return (
    <>
      <TopBar title="Gerenciar equipes" />
      <EventTabs active="blackjack" />
      <Link href="/eventos/blackjack" className="self-start text-sm font-bold">
        ‹ Voltar ao BlackJack
      </Link>
      {league.visible && league.season?.status === "ACTIVE" ? (
        <Notice tone="warn">
          A {league.season.name} da Liga está em andamento com o roster congelado no início. Trocas feitas agora valem para a próxima
          temporada: os pontos desta continuam com a equipe em que a pessoa começou.
        </Notice>
      ) : null}
      <Planner teamsVersion={(groups ?? []).map((g) => `${g.id}:${g.name}`).join("|")} />
      <details className="rounded-2xl bg-uva p-3">
        <summary className="cursor-pointer font-bold">Criar, renomear e apagar equipes</summary>
        <div className="pt-3">
          <GroupsEditor groups={(groups ?? []).map((g) => ({ ...g, members: count.get(g.id) ?? 0 }))} />
        </div>
      </details>
      <ChangeLog />
    </>
  );
}
