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

/** Pede ao ProfileWatcher para reler o perfil agora (ex.: depois de ler uma conversa). */
export function requestProfileCheck() {
  window.dispatchEvent(new Event("braets:profile-check"));
}
