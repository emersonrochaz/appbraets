"use client";
import { usePathname } from "next/navigation";
import { PillTabs } from "@/components/ui";

export function ModTabs() {
  const p = usePathname();
  return (
    <PillTabs
      label="Seções da Moderação"
      items={[
        { href: "/moderacao", label: "Consulta", active: p === "/moderacao" || p.startsWith("/moderacao/artigo") },
        { href: "/moderacao/ocorrencia", label: "Ocorrência", active: p.startsWith("/moderacao/ocorrencia") },
        { href: "/moderacao/casos", label: "Casos", active: p.startsWith("/moderacao/casos") },
      ]}
    />
  );
}
