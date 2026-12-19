"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUnreadMessages } from "@/lib/unread";

/** Atalho do chat: botão flutuante em todos os módulos, abre direto a lista de conversas e grupos. */
export function ChatFab() {
  const pathname = usePathname();
  const unread = useUnreadMessages();
  // No próprio chat (lista ou conversa) e nos stories em tela cheia o atalho não aparece.
  if (pathname.startsWith("/social/chat") || pathname.startsWith("/social/stories")) return null;
  // Feed e Meu perfil já têm o "+" (nova publicação) nesse lugar: o chat fica logo acima dele.
  const stacked = pathname === "/social" || pathname.startsWith("/social/eu");
  return (
    <Link
      href="/social/chat"
      aria-label={unread ? `Chat: ${unread} ${unread === 1 ? "mensagem não lida" : "mensagens não lidas"}` : "Chat"}
      className={`fixed right-[max(1rem,calc(50vw-224px))] z-30 flex size-14 items-center justify-center rounded-full bg-roxo text-white! ring-2 ring-lilas/40 shadow-[0_6px_20px_rgba(124,58,237,.5)] no-underline ${
        stacked
          ? "bottom-[calc(env(safe-area-inset-bottom)+10rem)] sm:bottom-[calc(env(safe-area-inset-bottom)+11rem)]"
          : "bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] sm:bottom-[calc(env(safe-area-inset-bottom)+6.5rem)]"
      }`}
    >
      <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5h16v11H9l-5 4z" />
        <path d="M8 9.5h8M8 12.5h5" />
      </svg>
      {unread ? (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-escuro px-1 text-[11px] ring-2 ring-noite font-bold text-white tabular">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
