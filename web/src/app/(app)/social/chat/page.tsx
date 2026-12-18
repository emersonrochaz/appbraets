import type { Metadata } from "next";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, PillTabs } from "@/components/ui";
import { time } from "@/lib/format";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { PublicUser } from "@/lib/types";
import { ChatRoom } from "./chat-client";

export const metadata: Metadata = { title: "Chat" };

type Conversation = PublicUser & { partner_id: string; last_content: string; last_at: string; last_from_me: boolean };

export default async function ChatPage({ searchParams }: PageProps<"/social/chat">) {
  const me = await requireProfile();
  const { aba } = await searchParams;
  const tab = aba === "conversas" ? "conversas" : "sala";
  const supabase = await createClient();

  const tabs = (
    <>
    {me.role !== "WAITLIST" ? <SocialTabs /> : null}
    <PillTabs
      label="Chat"
      items={[
        { href: "/social/chat", label: "Família Braets", active: tab === "sala" },
        { href: "/social/chat?aba=conversas", label: "Conversas", active: tab === "conversas" },
      ]}
    />
    </>
  );

  if (tab === "conversas") {
    const { data } = await supabase.rpc("chat_conversations");
    const convs = (data ?? []) as Conversation[];
    return (
      <>
        <TopBar title="Chat" />
        {tabs}
        {convs.length ? (
          <ul className="flex flex-col">
            {convs.map((c) => (
              <li key={c.partner_id}>
                <Link href={`/social/chat/${c.username}`} className="flex items-center gap-3 border-b border-uva-clara py-3 text-texto no-underline">
                  <Avatar name={c.nickname} url={c.avatar_url} role={c.role} size={44} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <strong>{c.nickname}</strong>
                    <span className="truncate text-sm text-texto-2">
                      {c.last_from_me ? "Você: " : ""}
                      {c.last_content}
                    </span>
                  </span>
                  <span className="text-xs text-texto-3">{time(c.last_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-texto-2">
            Nenhuma conversa privada ainda. Abra o perfil de alguém em <Link href="/social">Perfis</Link> e toque em Conversar.
          </p>
        )}
      </>
    );
  }

  const [{ data: msgs }, { data: people }] = await Promise.all([
    supabase
      .from("chat_messages")
      .select("id, sender_id, receiver_id, content, created_at")
      .is("receiver_id", null)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("users").select("id, username, nickname, avatar_url, role"),
  ]);

  return (
    <>
      <TopBar title="Chat" />
      {tabs}
      <ChatRoom
        me={{ id: me.id, username: me.username, nickname: me.nickname, avatar_url: me.avatar_url, role: me.role }}
        partner={null}
        initial={(msgs ?? []).reverse()}
        people={(people ?? []) as PublicUser[]}
      />
    </>
  );
}
