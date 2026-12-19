"use client";
import { useSyncExternalStore } from "react";

/** Contador de conversas não lidas, atualizado pelo ProfileWatcher (my_profile.unread_chats). */
let unread = 0;
const subs = new Set<() => void>();

export function setUnreadChats(n: number) {
  if (n === unread) return;
  unread = n;
  subs.forEach((f) => f());
}

export function useUnreadChats() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => unread,
    () => 0,
  );
}

/** Total de mensagens não lidas (atalho flutuante do chat); null = ainda não sabe, usa o de conversas. */
let unreadMessages: number | null = null;
const msgSubs = new Set<() => void>();

export function setUnreadMessages(n: number | null) {
  if (n === unreadMessages) return;
  unreadMessages = n;
  msgSubs.forEach((f) => f());
}

export function useUnreadMessages() {
  const chats = useUnreadChats();
  const msgs = useSyncExternalStore(
    (f) => {
      msgSubs.add(f);
      return () => msgSubs.delete(f);
    },
    () => unreadMessages,
    () => null,
  );
  return msgs ?? chats;
}

/** Pede ao ProfileWatcher para reler o perfil agora (ex.: depois de ler uma conversa). */
export function requestProfileCheck() {
  window.dispatchEvent(new Event("braets:profile-check"));
}
