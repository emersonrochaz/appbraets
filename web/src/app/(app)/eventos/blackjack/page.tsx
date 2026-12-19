import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Empty, Panel, RoleBadge } from "@/components/ui";
import { requireMember } from "@/lib/session";
import { BLACKJACK_TEAM_LIMIT } from "@/lib/event-modules";
import { createClient } from "@/lib/supabase/server";
import { isStaffProfile, type Role } from "@/lib/types";
import { EventTabs } from "../event-tabs";

export const metadata: Metadata = { title: "BlackJack" };

type Member = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role };

/** BlackJack (Eventos 2.0): a equipe da pessoa e quem joga nela. Quem define a equipe é a staff (RN15). */
export default async function BlackJackPage() {
  const profile = await requireMember();
  const staff = isStaffProfile(profile);
  const supabase = await createClient();
  const groupId = profile.blackjack_group_id;
  const [{ data: members }, { data: groups }] = await Promise.all([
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

  return (
    <>
      <TopBar title="BlackJack" />
      <EventTabs active="blackjack" />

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
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <strong className="truncate">{m.nickname}</strong>
                    {m.id === profile.id ? <span className="text-xs text-texto-3">(você)</span> : null}
                  </span>
                  <RoleBadge role={m.role} />
                </Link>
              </li>
            ))}
          </ul>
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
