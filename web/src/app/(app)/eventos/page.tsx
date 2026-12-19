import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Countdown } from "@/components/countdown";
import { EVENT_MODULES } from "@/lib/event-modules";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { EventTabs } from "./event-tabs";

export const metadata: Metadata = { title: "Eventos" };

type Stats = { boxes_found: number; next_cycle_at: string };

/** Central de Eventos (Eventos 2.0): um cartão por submódulo, cada um abre a tela dele. */
export default async function EventosPage() {
  const profile = await requireMember();
  const supabase = await createClient();
  const { data } = await supabase.rpc("home_stats");
  const s = data as Stats | null;

  // Resumo de cada cartão, usando o que já existe (ciclo do BOX, equipe do perfil).
  const summary: Record<string, React.ReactNode> = {
    box: s ? (
      <>
        <strong className="text-sol tabular">{s.boxes_found} de 20</strong> neste ciclo · vira em <Countdown to={s.next_cycle_at} />
      </>
    ) : null,
    blackjack: profile.group_name ? (
      <>
        Sua equipe: <strong className="text-texto">{profile.group_name}</strong>
      </>
    ) : (
      "Você ainda está sem equipe."
    ),
  };

  return (
    <>
      <TopBar title="Eventos" />
      <EventTabs active="central" />
      <ul className="flex flex-col gap-3">
        {EVENT_MODULES.map((m) => (
          <li key={m.id}>
            <Link
              href={m.href}
              className="flex items-center gap-4 rounded-2xl border border-borda bg-uva p-4 text-texto no-underline transition-colors hover:bg-uva-clara"
            >
              <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-roxo text-white [&_svg]:size-7">{m.icon}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <strong className="font-display text-xl">{m.title}</strong>
                <span className="text-sm text-texto-2">{m.subtitle}</span>
                {summary[m.id] ? <span className="text-sm text-texto-2">{summary[m.id]}</span> : null}
              </span>
              <span aria-hidden className="text-2xl text-texto-3">›</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-center text-xs text-texto-3">Dica: segure o botão Eventos na barra de baixo para ir direto ao BOX ou ao BlackJack.</p>
    </>
  );
}
