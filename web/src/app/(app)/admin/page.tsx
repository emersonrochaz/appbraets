import type { Metadata } from "next";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Empty, PillTabs, RoleBadge, ScBadge } from "@/components/ui";
import { onDate } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasLeaderPowers, TIER_LABEL, type ModTier, type Role } from "@/lib/types";
import { MemberMenu, PromoteButton, type AdminUser } from "./admin-client";

export const metadata: Metadata = { title: "Admin" };

type Row = {
  id: string;
  username: string;
  nickname: string;
  game_tag: string;
  name: string;
  role: Role;
  created_at: string;
  promoted_at: string | null;
  blackjack_group_id: string | null;
  group_name: string | null;
  avatar_url: string | null;
  server_mod_access: boolean;
  server_mod_tier: ModTier | null;
};

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const me = await requireStaff();
  const { aba } = await searchParams;
  const waitlist = aba === "espera";
  const allies = aba === "aliados";
  const supabase = await createClient();
  const [{ data: members }, { data: allyRows }, { data: waiting }, { data: groups }] = await Promise.all([
    supabase.rpc("admin_list_people", { p_tab: "MEMBERS" }),
    supabase.rpc("admin_list_people", { p_tab: "ALLIES" }),
    supabase.rpc("admin_list_people", { p_tab: "WAITLIST" }),
    supabase.from("blackjack_groups").select("id, name").order("name"),
  ]);
  const list = ((waitlist ? waiting : allies ? allyRows : members) ?? []) as Row[];
  const powers = hasLeaderPowers(me);
  const canReview = powers || me.role === "ADMIN";
  // Vagas por equipe (limite de 4): conta só membros; Aliado e Lista de Espera não ocupam vaga.
  const teamSize = new Map<string, number>();
  for (const u of (members ?? []) as Row[]) if (u.blackjack_group_id) teamSize.set(u.blackjack_group_id, (teamSize.get(u.blackjack_group_id) ?? 0) + 1);
  const groupsWithSize = (groups ?? []).map((g) => ({ ...g, members: teamSize.get(g.id) ?? 0 }));

  return (
    <>
      <TopBar title="Admin" />
      <PillTabs
        label="Seções do Admin"
        items={[
          { href: "/admin", label: `Membros ${members?.length ?? 0}`, active: !waitlist && !allies },
          { href: "/admin?aba=aliados", label: `Aliados ${allyRows?.length ?? 0}`, active: allies },
          { href: "/admin?aba=espera", label: `Espera ${waiting?.length ?? 0}`, active: waitlist },
          { href: "/admin/equipes", label: "Equipes", active: false },
          ...(canReview ? [{ href: "/admin/denuncias", label: "Denúncias", active: false }] : []),
        ]}
      />
      {list.length === 0 ? (
        <Empty>{waitlist ? "Ninguém na Lista de Espera agora." : allies ? "Nenhum Aliado ainda." : "Nenhum membro ainda."}</Empty>
      ) : (
        <>
        {waitlist ? (
          <p className="text-sm text-texto-2">
            Quem está na Lista de Espera só vê a tela de espera. Aceite como <strong className="text-texto">Membro</strong> (acesso a tudo
            da Família) ou como <strong className="text-texto">Aliado</strong> (só a Social e o grupo GERAL).
          </p>
        ) : allies ? (
          <p className="text-sm text-texto-2">
            Aliados usam a Social e o grupo GERAL do chat. Não veem Início, Mural nem Eventos e não entram no grupo Família Bræts.
          </p>
        ) : null}
        <ul className="flex flex-col">
          {list.map((u) => {
            const user: AdminUser = {
              id: u.id,
              nickname: u.nickname,
              role: u.role,
              groupId: u.blackjack_group_id,
              modAccess: u.server_mod_access,
              modTier: u.server_mod_tier,
            };
            return (
              <li key={u.id} className="flex items-center gap-3 border-b border-uva-clara py-3">
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={44} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <strong className="truncate">{u.nickname}</strong>
                    {!waitlist ? <RoleBadge role={u.role} /> : null}
                    {u.server_mod_access && u.server_mod_tier ? (
                      <ScBadge tier={TIER_LABEL[u.server_mod_tier]} />
                    ) : null}
                  </span>
                  <span className="truncate text-sm text-texto-2">
                    {u.name}, TAG {u.game_tag}
                  </span>
                  <span className="text-xs text-texto-3">
                    {waitlist
                      ? `Na fila desde ${onDate(u.created_at).replace(/^em /, "")}`
                      : allies
                        ? u.promoted_at ? `Aliado desde ${onDate(u.promoted_at).replace(/^em /, "")}` : "Aliado"
                        : u.group_name ? `Equipe ${u.group_name}` : "Sem equipe"}
                  </span>
                </div>
                {(waitlist || allies) && powers ? <PromoteButton id={u.id} nickname={u.nickname} fromWaitlist={waitlist} /> : null}
                {u.id !== me.id ? (
                  <MemberMenu user={user} viewerIsLeader={me.role === "LEADER"} viewerPowers={powers} viewerIsAdmin={me.role === "ADMIN"} groups={groupsWithSize} />
                ) : null}
              </li>
            );
          })}
        </ul>
        </>
      )}
    </>
  );
}
