import Link from "next/link";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, buttonClass, Empty, Panel, RoleBadge, ScBadge, SectionTitle } from "@/components/ui";
import { onDate } from "@/lib/format";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { PublicUser } from "@/lib/types";
import { signOut } from "@/app/(auth)/actions";
import {
  ChangePhoto,
  DeactivateSelf,
  DeleteTestimonial,
  SendGift,
  VisitTracker,
  WriteTestimonial,
} from "./social-client";

type Details = PublicUser & { group_name: string | null; birthday: string };

/** Perfil estilo Orkut (RN08): foto, nickname, cargo, equipe, vitrine, depoimentos e visitantes. */
export async function ProfileView({ username }: { username: string | null }) {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_details", { p_username: username ?? me.username });
  const p = data as Details | null;
  if (!p) notFound();
  const isMe = p.id === me.id;

  const [{ data: gifts }, { data: testimonials }, { data: visitors }, { data: catalog }] = await Promise.all([
    supabase
      .from("user_gifts")
      .select("id, sent_at, gifts_catalog(name, emoji), sender:users!user_gifts_sender_id_fkey(nickname, username)")
      .eq("receiver_id", p.id)
      .order("sent_at", { ascending: false })
      .limit(60),
    supabase
      .from("testimonials")
      .select("id, content, created_at, author:users!testimonials_author_id_fkey(id, nickname, username, avatar_url, role)")
      .eq("target_id", p.id)
      .order("created_at", { ascending: false }),
    supabase.rpc("profile_visitors", { p_profile: p.id }),
    isMe ? Promise.resolve({ data: [] }) : supabase.from("gifts_catalog").select("id, name, emoji, cost_points").order("cost_points"),
  ]);

  type GiftRow = { id: string; sent_at: string; gifts_catalog: { name: string; emoji: string } | null; sender: { nickname: string } | null };
  type TestimonialRow = { id: string; content: string; created_at: string; author: PublicUser | null };

  return (
    <>
      {!isMe ? <VisitTracker profileId={p.id} /> : null}
      <TopBar title={isMe ? "Meu perfil" : "Perfil"} />
      {me.role !== "WAITLIST" ? <SocialTabs /> : null}

      <Panel className="flex flex-col items-center gap-3 text-center">
        <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={88} />
        <div className="flex flex-col items-center gap-1">
          <h2 className="font-display text-[28px] leading-none">{p.nickname}</h2>
          <span className="text-sm text-texto-3">@{p.username}</span>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <RoleBadge role={p.role} />
          {isMe && me.server_mod_access ? <ScBadge /> : null}
          <span className="rounded-full bg-uva-clara px-2.5 py-0.5 text-[13px] font-bold text-texto-2">
            {p.group_name ? `Equipe ${p.group_name}` : "Sem equipe"}
          </span>
        </div>
        {isMe ? (
          <ChangePhoto userId={me.id} />
        ) : (
          <div className="flex flex-wrap justify-center gap-2">
            <SendGift receiverId={p.id} receiverName={p.nickname} gifts={catalog ?? []} points={me.checkin_points} />
            <Link href={`/social/chat/${p.username}`} className={buttonClass("contorno")}>
              Conversar
            </Link>
          </div>
        )}
      </Panel>

      <SectionTitle>Presentes</SectionTitle>
      {(gifts as unknown as GiftRow[] | null)?.length ? (
        <ul className="grid grid-cols-4 gap-2">
          {(gifts as unknown as GiftRow[]).map((g) => (
            <li
              key={g.id}
              className="flex flex-col items-center gap-0.5 rounded-2xl bg-uva p-2 text-center"
              title={`${g.gifts_catalog?.name} de ${g.sender?.nickname ?? "alguém"} ${onDate(g.sent_at)}`}
            >
              <span className="text-2xl" aria-hidden>{g.gifts_catalog?.emoji}</span>
              <span className="truncate text-xs text-texto-2">{g.sender?.nickname ?? ""}</span>
              <span className="sr-only">{`${g.gifts_catalog?.name} de ${g.sender?.nickname ?? "alguém"}`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{isMe ? "Os presentes que você receber aparecem aqui." : "Ainda sem presentes. Que tal mandar o primeiro?"}</Empty>
      )}

      <SectionTitle>Depoimentos</SectionTitle>
      {!isMe ? <WriteTestimonial targetId={p.id} /> : null}
      {(testimonials as unknown as TestimonialRow[] | null)?.length ? (
        <ul className="flex flex-col gap-2">
          {(testimonials as unknown as TestimonialRow[]).map((t) => (
            <li key={t.id} className="flex gap-3 rounded-2xl bg-uva p-3">
              {t.author ? <Avatar name={t.author.nickname} url={t.author.avatar_url} role={t.author.role} size={40} /> : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="truncate">{t.author?.nickname ?? "Perfil desativado"}</strong>
                  <span className="shrink-0 text-xs text-texto-3">{onDate(t.created_at)}</span>
                </div>
                <p className="whitespace-pre-line break-words text-texto-2">{t.content}</p>
                {isMe ? (
                  <span className="self-end">
                    <DeleteTestimonial id={t.id} author={t.author?.nickname ?? "alguém"} />
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nenhum depoimento ainda.</Empty>
      )}

      <SectionTitle>Visitaram este perfil</SectionTitle>
      {(visitors as PublicUser[] | null)?.length ? (
        <ul className="flex gap-3 overflow-x-auto pb-1">
          {(visitors as PublicUser[]).map((v) => (
            <li key={v.id}>
              <Link href={v.id === me.id ? "/social/eu" : `/social/perfil/${v.username}`} className="flex w-16 flex-col items-center gap-1 text-texto no-underline">
                <Avatar name={v.nickname} url={v.avatar_url} role={v.role} size={44} />
                <span className="w-full truncate text-center text-xs">{v.nickname}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Ninguém visitou ainda.</Empty>
      )}

      {isMe ? (
        <div className="mt-4 flex flex-col gap-3 border-t border-uva-clara pt-4">
          <form action={signOut}>
            <button type="submit" className={buttonClass("fantasma", "lg", "w-full")}>
              Sair
            </button>
          </form>
          <DeactivateSelf isLeader={me.role === "LEADER"} />
        </div>
      ) : null}
    </>
  );
}
