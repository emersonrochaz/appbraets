"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar, Empty } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { AppNotification } from "@/lib/types";

function describe(n: AppNotification): { text: string; href: string } {
  const official = n.official_event_id ? `/mural?aba=sunday#oficial-${n.official_event_id}` : "/mural?aba=sunday";
  const profile = `/social/perfil/${n.actor_username}`;
  const post = n.post_id ? `/social/post/${n.post_id}` : profile;
  const preview = n.preview ? `: “${n.preview}”` : "";
  switch (n.type) {
    case "FRIEND_REQUEST":
      return { text: "quer ser seu amigo(a).", href: "/social/amigos/eu" };
    case "FRIEND_ACCEPTED":
      return { text: "aceitou seu pedido de amizade.", href: profile };
    case "POST_LIKE":
      return { text: "curtiu sua publicação.", href: post };
    case "COMMENT_LIKE":
      return { text: `curtiu seu comentário${preview}`, href: post };
    case "WELCOME_BONUS":
      return { text: n.preview ?? "Você ganhou 50 pontos de boas-vindas!", href: "/social/eu" };
    case "LEAGUE_PRIZE":
      return { text: n.preview ?? "Você ganhou um prêmio na Liga BlackJack!", href: "/inicio/carteira" };
    case "POST_COMMENT":
      return { text: `comentou na sua publicação${preview}`, href: post };
    case "POST_TAG":
      return { text: "marcou você numa publicação.", href: post };
    case "GIFT":
      return { text: `mandou um presente${n.preview ? `: ${n.preview}` : "."}`, href: "/social/eu?aba=presentes" };
    case "GIFT_PUBLIC":
      return {
        text: `enviou ${n.preview ?? "um presente"} para ${n.gift_receiver_nickname ?? "alguém"}.`,
        href: n.gift_receiver_username ? `/social/perfil/${n.gift_receiver_username}?aba=presentes` : profile,
      };
    case "TESTIMONIAL":
      return { text: "escreveu um depoimento para você. Aprove para aparecer no perfil.", href: "/social/eu?aba=depoimentos" };
    case "MESSAGE":
      return { text: `mandou mensagem${preview}`, href: n.conversation_id ? `/social/chat/c/${n.conversation_id}` : `/social/chat/${n.actor_username}` };
    case "CHAT_REPLY":
      return { text: `respondeu sua mensagem${preview}`, href: n.conversation_id ? `/social/chat/c/${n.conversation_id}` : "/social/chat" };
    case "CHAT_MENTION":
      return { text: `mencionou você no grupo${preview}`, href: n.conversation_id ? `/social/chat/c/${n.conversation_id}` : "/social/chat" };
    case "GROUP_ADDED":
      return { text: `adicionou você ao grupo${n.preview ? ` "${n.preview}"` : ""}.`, href: n.conversation_id ? `/social/chat/c/${n.conversation_id}` : "/social/chat" };
    case "OFFICIAL_EVENT_NEW":
      return { text: `novo evento no Mural: ${n.preview ?? ""}`, href: official };
    case "OFFICIAL_EVENT_CHANGED":
      return { text: `mudou: ${n.preview ?? ""}`, href: official };
    case "OFFICIAL_EVENT_REMINDER":
      return { text: `🔔 ${n.preview ?? "Seu evento começa em breve"}`, href: official };
  }
}

export function NotificationList({ initial }: { initial: AppNotification[] }) {
  // Guarda a lista como chegou (com as "novas" marcadas) e avisa o banco que foi lida.
  const [items] = useState(initial);
  const router = useRouter();
  useEffect(() => {
    if (!initial.some((n) => !n.read)) return;
    void supabaseBrowser()
      .rpc("mark_notifications_read")
      .then(() => router.refresh());
  }, [initial, router]);

  if (!items.length) return <Empty>Nada por aqui ainda. Curtidas, comentários, pedidos de amizade e presentes aparecem aqui.</Empty>;

  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((n) => {
        const d = describe(n);
        return (
          <li key={n.id}>
            <Link
              href={d.href}
              className={`flex items-start gap-3 rounded-2xl p-3 text-texto no-underline ${n.read ? "bg-uva/60" : "bg-uva ring-1 ring-lilas/40"}`}
            >
              {n.actor_nickname ? (
                <Avatar name={n.actor_nickname} url={n.actor_avatar_url} role={n.actor_role ?? undefined} size={44} />
              ) : (
                <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-roxo/30 text-xl">
                  {n.type === "WELCOME_BONUS" ? "🎁" : n.type === "LEAGUE_PRIZE" ? "🏆" : "📅"}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="line-clamp-3 break-words">
                  <strong>{n.actor_nickname ?? (n.type === "WELCOME_BONUS" ? "Família Bræts" : n.type === "LEAGUE_PRIZE" ? "Liga BlackJack" : "Sunday City")}</strong> {d.text}
                </span>
                <span className="text-xs text-texto-3">{timeAgo(n.created_at)}</span>
              </span>
              {!n.read ? <span aria-label="nova" className="mt-2 size-2.5 shrink-0 rounded-full bg-coral" /> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
