"use client";
import { usePathname } from "next/navigation";
import { PillTabs } from "@/components/ui";

/** Abas da Social para quem tem a barra principal (DESIGN.md §3.2). Lista de Espera usa a barra inferior. */
export function SocialTabs() {
  const p = usePathname();
  return (
    <PillTabs
      label="Seções da Social"
      items={[
        { href: "/social", label: "Perfis", active: p === "/social" || p.startsWith("/social/perfil") },
        { href: "/social/chat", label: "Chat", active: p.startsWith("/social/chat") },
        { href: "/social/aniversarios", label: "Aniversários", active: p.startsWith("/social/aniversarios") },
        { href: "/social/eu", label: "Eu", active: p.startsWith("/social/eu") },
      ]}
    />
  );
}
