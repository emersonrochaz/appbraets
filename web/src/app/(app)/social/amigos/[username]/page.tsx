import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, inputClass, SectionTitle } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { ProfileDetails, Role, ShownAvailability } from "@/lib/types";
import { FriendRows } from "../../profile-client";
import { RequestActions } from "./requests";

export const metadata: Metadata = { title: "Amigos" };

const PAGE = 30;

type Friend = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; availability: ShownAvailability | null; accepted_at: string };
type Request = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; incoming: boolean };

/** Lista completa de amigos, com busca e páginas. No próprio perfil, também os pedidos. */
export default async function AmigosPage({ params, searchParams }: PageProps<"/social/amigos/[username]">) {
  const [{ username }, { q, p }] = await Promise.all([params, searchParams]);
  const me = await requireProfile();
  const isMe = username === "eu" || username.toLowerCase() === me.username.toLowerCase();
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_details", { p_username: isMe ? me.username : decodeURIComponent(username) });
  const owner = data as ProfileDetails | null;
  if (!owner) notFound();

  const search = typeof q === "string" ? q.slice(0, 50) : "";
  const page = Math.max(0, Number(typeof p === "string" ? p : 0) || 0);
  const [{ data: friends }, { data: requests }] = await Promise.all([
    supabase.rpc("friends_of", { p_user: owner.id, p_search: search, p_limit: PAGE + 1, p_offset: page * PAGE }),
    isMe ? supabase.rpc("my_friend_requests") : Promise.resolve({ data: [] }),
  ]);
  const list = (friends ?? []) as Friend[];
  const hasMore = list.length > PAGE;
  const reqs = (requests ?? []) as Request[];
  const base = `/social/amigos/${isMe ? "eu" : owner.username}`;
  const qs = (n: number) => `${base}?${new URLSearchParams({ ...(search ? { q: search } : {}), p: String(n) })}`;

  return (
    <>
      <TopBar title={isMe ? "Meus amigos" : `Amigos de ${owner.nickname}`} />
      <Link href={isMe ? "/social/eu" : `/social/perfil/${owner.username}`} className="self-start text-sm font-bold">
        ← Voltar ao perfil
      </Link>

      {isMe && reqs.length ? (
        <section className="flex flex-col gap-2">
          <SectionTitle>Pedidos de amizade</SectionTitle>
          <ul className="flex flex-col">
            {reqs.map((r) => (
              <li key={r.id} className="flex items-center gap-3 border-b border-uva-clara py-2.5">
                <Link href={`/social/perfil/${r.username}`} className="flex min-w-0 flex-1 items-center gap-3 text-texto no-underline">
                  <Avatar name={r.nickname} url={r.avatar_url} role={r.role} size={44} />
                  <span className="flex min-w-0 flex-col">
                    <strong className="truncate">{r.nickname}</strong>
                    <span className="text-xs text-texto-3">{r.incoming ? "quer ser seu amigo" : "pedido enviado por você"}</span>
                  </span>
                </Link>
                <RequestActions userId={r.id} incoming={r.incoming} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form role="search" action={base} className="flex gap-2">
        <label htmlFor="busca-amigos" className="sr-only">
          Buscar amigo por nome ou @usuário
        </label>
        <input id="busca-amigos" name="q" defaultValue={search} placeholder="Buscar por nome ou @usuário" className={inputClass} autoComplete="off" />
      </form>

      {list.length === 0 ? (
        <p className="text-texto-2">{search ? "Ninguém encontrado." : "Nenhum amigo ainda."}</p>
      ) : (
        <FriendRows friends={list.slice(0, PAGE)} meId={me.id} />
      )}

      <div className="flex justify-between">
        {page > 0 ? <Link href={qs(page - 1)} className="font-bold">← Anteriores</Link> : <span />}
        {hasMore ? <Link href={qs(page + 1)} className="font-bold">Próximos →</Link> : null}
      </div>
    </>
  );
}
