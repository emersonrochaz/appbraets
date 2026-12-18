"use client";
import { useEffect, useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar, Button, RoleBadge } from "@/components/ui";
import { time } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { PublicUser } from "@/lib/types";

type Msg = { id: string; sender_id: string; receiver_id: string | null; content: string; created_at: string };

/**
 * Chat em tempo real (RN16): sala geral (partner = null) ou conversa privada.
 * Não existe opção de apagar mensagem (CA-29).
 */
export function ChatRoom({
  me,
  partner,
  initial,
  people,
  closedNotice,
}: {
  me: PublicUser;
  partner: PublicUser | null;
  initial: Msg[];
  people: PublicUser[];
  /** Quando não dá para mandar mensagem (privacidade da outra pessoa): aviso no lugar da caixa de texto. */
  closedNotice?: string;
}) {
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [users, setUsers] = useState(() => new Map(people.map((p) => [p.id, p])));
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const toast = useToast();

  const belongs = (m: Msg) =>
    partner
      ? (m.sender_id === me.id && m.receiver_id === partner.id) || (m.sender_id === partner.id && m.receiver_id === me.id)
      : m.receiver_id === null;

  useEffect(() => {
    const supabase = supabaseBrowser();
    const channel = supabase
      .channel(`chat-${partner?.id ?? "sala"}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, async (payload) => {
        const m = payload.new as Msg;
        if (!belongs(m)) return;
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (!users.has(m.sender_id)) {
          const { data } = await supabase.from("users").select("id, username, nickname, avatar_url, role").eq("id", m.sender_id).maybeSingle();
          if (data) setUsers((u) => new Map(u).set(data.id, data as PublicUser));
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner?.id, me.id]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const send = async () => {
    const content = text.trim();
    if (!content) return;
    setSending(true);
    const { data, error } = await supabaseBrowser()
      .from("chat_messages")
      .insert({ content, receiver_id: partner?.id ?? null })
      .select("id, sender_id, receiver_id, content, created_at")
      .single();
    setSending(false);
    if (error) return toast(errorMessage(error), "erro");
    setText("");
    setMessages((prev) => (prev.some((x) => x.id === data.id) ? prev : [...prev, data as Msg]));
  };

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-2" aria-live="polite">
        {messages.length === 0 ? (
          <li className="text-center text-texto-3">{partner ? `Mande a primeira mensagem para ${partner.nickname}.` : "Ninguém falou nada ainda. Comece a conversa!"}</li>
        ) : null}
        {messages.map((m, i) => {
          const mine = m.sender_id === me.id;
          const author = users.get(m.sender_id);
          const showAuthor = !partner && !mine && messages[i - 1]?.sender_id !== m.sender_id;
          return (
            <li key={m.id} className={`flex items-end gap-2 ${mine ? "justify-end" : ""}`}>
              {!partner && !mine ? (
                <span className={showAuthor ? "" : "invisible"}>
                  <Avatar name={author?.nickname ?? "?"} url={author?.avatar_url} role={author?.role} size={32} />
                </span>
              ) : null}
              <div
                className={`flex max-w-[78%] flex-col gap-0.5 rounded-2xl px-3 py-2 ${
                  mine ? "rounded-br-sm bg-roxo text-white" : "rounded-bl-sm bg-uva"
                }`}
              >
                {showAuthor && author ? (
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    {author.nickname} <RoleBadge role={author.role} />
                  </span>
                ) : null}
                <p className="whitespace-pre-line break-words">{m.content}</p>
                <span className={`self-end text-[11px] ${mine ? "text-white" : "text-texto-3"}`}>{time(m.created_at)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <div ref={bottom} />
      {closedNotice ? (
        <p className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] rounded-2xl bg-uva p-3 text-center text-sm text-texto-2">{closedNotice}</p>
      ) : (
      <form
        className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] flex gap-2 rounded-2xl bg-noite py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor="mensagem" className="sr-only">
          Mensagem
        </label>
        <input
          id="mensagem"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          placeholder={partner ? `Mensagem para ${partner.nickname}` : "Mensagem para a Família Braets"}
          className="h-12 min-w-0 flex-1 rounded-xl border border-borda bg-uva-clara px-3.5 text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
        />
        <Button type="submit" loading={sending} disabled={!text.trim()} className="shrink-0">
          Enviar
        </Button>
      </form>
      )}
    </div>
  );
}
