import type { Metadata } from "next";
import Link from "next/link";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, inputClass, RoleBadge } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AVAILABILITY_COLOR, isMemberRole, type PublicUser, type ShownAvailability } from "@/lib/types";

export const metadata: Metadata = { title: "Membros" };

/** Busca de membros (antiga tela "Perfis"). */
export default async function MembrosPage({ searchParams }: PageProps<"/social/membros">) {
  const profile = await requireProfile();
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 50) : "";
  const supabase = await createClient();
  const { data } = await supabase.rpc("search_members", { p_search: search, p_limit: 200 });
  const users = (data ?? []) as (PublicUser & { availability: ShownAvailability | null })[];

  return (
    <>
      <TopBar title="Membros" />
      {isMemberRole(profile.role) ? <SocialTabs /> : null}
      <form role="search" action="/social/membros" className="flex gap-2">
        <label htmlFor="busca" className="sr-only">
          Buscar por nome ou @usuário
        </label>
        <input id="busca" name="q" defaultValue={search} placeholder="Buscar por nome ou @usuário" className={inputClass} autoComplete="off" />
      </form>
      {users.length === 0 ? <p className="text-texto-2">Ninguém encontrado.</p> : null}
      <ul className="flex flex-col">
        {users.map((u) => (
          <li key={u.id}>
            <Link
              href={u.id === profile.id ? "/social/eu" : `/social/perfil/${u.username}`}
              className="flex min-h-14 items-center gap-3 border-b border-uva-clara py-2.5 text-texto no-underline"
            >
              <span className="relative">
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={44} />
                {u.availability && u.availability !== "OFFLINE" ? (
                  <span aria-hidden className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-noite" style={{ background: AVAILABILITY_COLOR[u.availability] }} />
                ) : null}
              </span>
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
