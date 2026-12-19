import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { PillTabs } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { hasLeaderPowers } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { GroupsEditor } from "../admin-client";

export const metadata: Metadata = { title: "Equipes" };

export default async function EquipesPage() {
  const me = await requireStaff();
  const supabase = await createClient();
  const [{ data: groups }, { data: users }] = await Promise.all([
    supabase.from("blackjack_groups").select("id, name").order("name"),
    supabase.from("users").select("blackjack_group_id").not("blackjack_group_id", "is", null).not("role", "in", "(WAITLIST,ALLY)"),
  ]);
  const count = new Map<string, number>();
  for (const u of users ?? []) {
    const g = u.blackjack_group_id as string;
    count.set(g, (count.get(g) ?? 0) + 1);
  }

  return (
    <>
      <TopBar title="Admin" />
      <PillTabs
        label="Seções do Admin"
        items={[
          { href: "/admin", label: "Membros", active: false },
          { href: "/admin?aba=espera", label: "Espera", active: false },
          { href: "/admin/equipes", label: "Equipes", active: true },
          ...(hasLeaderPowers(me) || me.role === "ADMIN" ? [{ href: "/admin/denuncias", label: "Denúncias", active: false }] : []),
        ]}
      />
      <Link
        href="/eventos/blackjack/gerenciar"
        className="flex items-center justify-between rounded-2xl bg-roxo px-4 py-3 font-bold text-white no-underline"
      >
        Distribuir integrantes em lote <span aria-hidden>›</span>
      </Link>
      <GroupsEditor groups={(groups ?? []).map((g) => ({ ...g, members: count.get(g.id) ?? 0 }))} />
    </>
  );
}
