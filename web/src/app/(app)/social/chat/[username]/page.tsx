import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Avatar } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { PublicUser } from "@/lib/types";
import { ChatRoom } from "../chat-client";

export const metadata: Metadata = { title: "Conversa" };

export default async function ConversaPage({ params }: PageProps<"/social/chat/[username]">) {
  const me = await requireProfile();
  const { username } = await params;
  const supabase = await createClient();
  const { data: partner } = await supabase
    .from("users")
    .select("id, username, nickname, avatar_url, role")
    .ilike("username", decodeURIComponent(username).replace(/[\\%_]/g, (c) => "\\" + c))
    .maybeSingle();
  if (!partner) notFound();
  if (partner.id === me.id) redirect("/social/chat");

  const { data: msgs } = await supabase
    .from("chat_messages")
    .select("id, sender_id, receiver_id, content, created_at")
    .or(`and(sender_id.eq.${me.id},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${me.id})`)
    .order("created_at", { ascending: false })
    .limit(200);

  const meUser: PublicUser = { id: me.id, username: me.username, nickname: me.nickname, avatar_url: me.avatar_url, role: me.role };
  const p = partner as PublicUser;

  return (
    <>
      <header className="flex items-center gap-3">
        <Link href="/social/chat?aba=conversas" aria-label="Voltar para as conversas" className="text-2xl no-underline">
          ←
        </Link>
        <Link href={`/social/perfil/${p.username}`} className="flex items-center gap-3 text-texto no-underline">
          <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={44} />
          <h1 className="font-display text-[26px] leading-none">{p.nickname}</h1>
        </Link>
      </header>
      <ChatRoom me={meUser} partner={p} initial={(msgs ?? []).reverse()} people={[meUser, p]} />
    </>
  );
}
