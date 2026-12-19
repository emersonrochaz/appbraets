import { PillTabs } from "@/components/ui";
import { EVENT_MODULES } from "@/lib/event-modules";

/** Abas no topo dos eventos: Central e cada submódulo (Voltar leva à Central). */
export function EventTabs({ active }: { active: "central" | string }) {
  return (
    <PillTabs
      label="Eventos"
      items={[
        { href: "/eventos", label: "Central", active: active === "central" },
        ...EVENT_MODULES.map((m) => ({ href: m.href, label: m.title, active: active === m.id })),
      ]}
    />
  );
}
