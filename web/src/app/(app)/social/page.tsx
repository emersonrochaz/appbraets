import type { Metadata } from "next";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Panel, RoleBadge } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { PublicUser } from "@/lib/types";
import { CheckinPanel } from "./social-client";

export const metadata: Metadata = { title: "Perfis" };

export default async function PerfisPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [{ data: users }, { data: birthdays }] = await Promise.all([
    supabase.from("users").select("id, username, nickname, avatar_url, role").eq("is_active", true).order("nickname"),
    supabase.rpc("birthdays_this_month"),
  ]);
  const today = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric" }).format(new Date()));
  const todays = ((birthdays ?? []) as (PublicUser & { day: number })[]).filter((b) => b.day === today);

  return (
    <>
      <TopBar title="Perfis" />
      {profile.role !== "WAITLIST" ? <SocialTabs /> : null}
      <CheckinPanel points={profile.checkin_points} nextAt={profile.next_checkin_at} />

      {todays.length ? (
        <Panel className="flex flex-col gap-2">
          <span className="font-bold text-sol">🎂 Aniversário hoje</span>
          {todays.map((b) => (
            <Link key={b.id} href={`/social/perfil/${b.username}`} className="flex items-center gap-3 text-texto no-underline">
              <Avatar name={b.nickname} url={b.avatar_url} role={b.role} size={40} />
              <span className="font-bold">{b.nickname}</span>
            </Link>
          ))}
        </Panel>
      ) : null}

      <ul className="flex flex-col">
        {((users ?? []) as PublicUser[]).map((u) => (
          <li key={u.id}>
            <Link
              href={u.id === profile.id ? "/social/eu" : `/social/perfil/${u.username}`}
              className="flex min-h-14 items-center gap-3 border-b border-uva-clara py-2.5 text-texto no-underline"
            >
              <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={44} />
              <span className="flex min-w-0 flex-1 flex-col">
                <strong className="truncate">{u.nickname}</strong>
                <span className="text-sm text-texto-3">@{u.username}</span>
              </span>
              <RoleBadge role={u.role} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
