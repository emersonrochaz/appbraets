import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { ChatMessage, ConversationHeader } from "@/lib/chat";
import { DEFAULT_LIMITS, type ChatLimits } from "@/lib/stickers";
import { Conversation } from "./conversation";

export const metadata: Metadata = { title: "Conversa" };

const PAGE = 50;

/** Conversa em tela cheia (sem barra inferior nem abas), como no WhatsApp. */
export default async function ConversaPage({ params, searchParams }: PageProps<"/social/chat/c/[id]">) {
  const me = await requireProfile();
  const { id } = await params;
  const { msg } = await searchParams;
  const focus = typeof msg === "string" && /^[0-9a-f-]{36}$/i.test(msg) ? msg : null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: h } = await supabase.rpc("conversation_header", { p_conv: id });
  const header = h as ConversationHeader | null;
  if (!header) notFound();
  const [{ data: rows }, { data: lim }] = await Promise.all([
    supabase.rpc("chat_history", { p_conv: id, p_limit: PAGE }),
    supabase.from("chat_limits").select("*").maybeSingle(),
  ]);
  let messages = (rows ?? []) as ChatMessage[];
  // Abre na primeira não lida: se ela for mais antiga que a página, traz até 200 mensagens.
  const firstIsUnread = messages.length === PAGE && messages[0].created_at > header.me.last_read_at && messages[0].sender.id !== me.id;
  if (firstIsUnread) {
    const { data: more } = await supabase.rpc("chat_history", { p_conv: id, p_limit: 200 });
    messages = (more ?? []) as ChatMessage[];
  }
  return (
    <Conversation
      key={id}
      header={header}
      initial={messages}
      hasMore={messages.length >= PAGE}
      focus={focus}
      limits={(lim as ChatLimits | null) ?? DEFAULT_LIMITS}
      me={{ id: me.id, username: me.username, nickname: me.nickname, avatar_url: me.avatar_url, role: me.role }}
    />
  );
}
