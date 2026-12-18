import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Avatar } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AVAILABILITY_COLOR, AVAILABILITY_LABEL, type ProfileDetails, type PublicUser } from "@/lib/types";
import { ChatRoom } from "../chat-client";

export const metadata: Metadata = { title: "Conversa" };

export default async function ConversaPage({ params }: PageProps<"/social/chat/[username]">) {
  const me = await requireProfile();
  const { username } = await params;
  const supabase = await createClient();
  // profile_details já esconde quem bloqueou ou foi bloqueado.
  const { data } = await supabase.rpc("profile_details", { p_username: decodeURIComponent(username) });
  const partner = data as ProfileDetails | null;
  if (!partner) notFound();
  if (partner.id === me.id) redirect("/social/chat");

  const [{ data: msgs }] = await Promise.all([
    supabase
      .from("chat_messages")
      .select("id, sender_id, receiver_id, content, created_at")
      .or(`and(sender_id.eq.${me.id},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${me.id})`)
      .order("created_at", { ascending: false })
      .limit(200),
    // Abrir a conversa limpa as notificações de mensagem dessa pessoa.
    supabase.rpc("mark_chat_notifications_read", { p_user: partner.id }),
  ]);

  const meUser: PublicUser = { id: me.id, username: me.username, nickname: me.nickname, avatar_url: me.avatar_url, role: me.role };
  const p: PublicUser = { id: partner.id, username: partner.username, nickname: partner.nickname, avatar_url: partner.avatar_url, role: partner.role };
  const av = partner.availability && partner.availability !== "INVISIBLE" ? partner.availability : null;

  return (
    <>
      <header className="flex items-center gap-3">
        <Link href="/social/chat?aba=conversas" aria-label="Voltar para as conversas" className="text-2xl no-underline">
          ←
        </Link>
        <Link href={`/social/perfil/${p.username}`} className="flex min-w-0 items-center gap-3 text-texto no-underline">
          <span className="relative">
            <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={44} />
            {av ? (
              <span aria-hidden className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-noite" style={{ background: AVAILABILITY_COLOR[av] }} />
            ) : null}
          </span>
          <span className="flex min-w-0 flex-col">
            <h1 className="truncate font-display text-[26px] leading-none">{p.nickname}</h1>
            {av ? <span className="text-xs text-texto-3">{AVAILABILITY_LABEL[av]}</span> : null}
          </span>
        </Link>
      </header>
      <ChatRoom
        me={meUser}
        partner={p}
        initial={(msgs ?? []).reverse()}
        people={[meUser, p]}
        closedNotice={partner.can_message ? undefined : `${p.nickname} só recebe mensagens de amigos. Peça amizade pelo perfil.`}
      />
    </>
  );
}
