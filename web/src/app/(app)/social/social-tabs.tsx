"use client";
import { usePathname } from "next/navigation";
import { PillTabs } from "@/components/ui";
import { useUnreadChats } from "@/lib/unread";

/** Abas da Social para quem tem a barra principal (DESIGN.md §3.2). Lista de Espera usa a barra inferior. */
export function SocialTabs() {
  const p = usePathname();
  const unread = useUnreadChats();
  return (
    <PillTabs
      label="Seções da Social"
      items={[
        { href: "/social", label: "Feed", active: p === "/social" || p.startsWith("/social/perfil") || p.startsWith("/social/membros") || p.startsWith("/social/post") || p.startsWith("/social/publicar") || p.startsWith("/social/amigos") },
        { href: "/social/chat", label: "Chat", active: p.startsWith("/social/chat"), badge: unread },
        { href: "/social/aniversarios", label: "Aniversários", active: p.startsWith("/social/aniversarios") },
        { href: "/social/eu", label: "Eu", active: p.startsWith("/social/eu") },
      ]}
    />
  );
}
