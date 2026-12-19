import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { DateBlock, Panel, SectionTitle, Empty } from "@/components/ui";
import { BoxTrail } from "@/components/box-trail";
import { Countdown } from "@/components/countdown";
import { dateBlock, eventDate, time } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { GemsForm } from "./gems-form";
import { LiveRefresh } from "@/components/live-refresh";

export const metadata: Metadata = { title: "Início" };

type Stats = { active_members: number; allies?: number; waitlist: number; boxes_found: number; cycle_started_at: string; next_cycle_at: string };

export default async function InicioPage() {
  const profile = await requireMember();
  const supabase = await createClient();
  const [{ data: stats }, { data: events }] = await Promise.all([
    supabase.rpc("home_stats"),
    supabase
      .from("events")
      .select("id, title, scheduled_at, event_attendances(count)")
      .eq("status", "OPEN")
      .gt("scheduled_at", new Date().toISOString())
      .order("scheduled_at", { ascending: true })
      .limit(5),
  ]);
  const s = stats as Stats;
  const morning = new Date(s.cycle_started_at).getUTCHours() === 12;

  return (
    <>
      <LiveRefresh tables={["cycle_boxes", "events", "event_attendances"]} />
      <TopBar title={`Oi, ${profile.nickname}`} />

      <Panel className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <span className="font-bold">Ciclo da {morning ? "manhã" : "noite"}</span>
          <span className="text-sm text-texto-2">Vira às {morning ? "21h" : "9h"}</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="font-display text-5xl leading-none text-sol tabular">
            {s.boxes_found} <span className="text-2xl text-texto-2">de 20</span>
          </span>
          <span className="text-sm text-texto-2">
            faltam <Countdown to={s.next_cycle_at} />
          </span>
        </div>
        <BoxTrail found={s.boxes_found} />
        <Link href="/box" className="self-start font-bold">
          Abrir o mapa
        </Link>
      </Panel>

      <GemsForm initial={profile.gems_count} />

      <p className="text-texto-2">
        A Família Braets tem <strong className="text-texto">{s.active_members} {s.active_members === 1 ? "membro" : "membros"}</strong>
        {s.allies ? (
          <>
            , <strong className="text-texto">{s.allies} {s.allies === 1 ? "aliado" : "aliados"}</strong>
          </>
        ) : null}{" "}
        e <strong className="text-texto">{s.waitlist} na Lista de Espera</strong>.{" "}
        {profile.group_name ? (
          <>
            Você joga na equipe <strong className="text-texto">{profile.group_name}</strong>.
          </>
        ) : (
          <>Você ainda está sem equipe.</>
        )}
      </p>

      <SectionTitle>Próximas atividades</SectionTitle>
      {events?.length ? (
        <ul className="flex flex-col">
          {events.map((e) => {
            const b = dateBlock(e.scheduled_at);
            const count = (e.event_attendances as unknown as { count: number }[])[0]?.count ?? 0;
            return (
              <li key={e.id}>
                <Link href={`/mural#evento-${e.id}`} className="flex items-center gap-3 border-b border-uva-clara py-3 text-texto no-underline">
                  <DateBlock {...b} />
                  <span className="flex min-w-0 flex-col">
                    <strong className="truncate">{e.title}</strong>
                    <span className="text-sm text-texto-2" title={eventDate(e.scheduled_at)}>
                      {time(e.scheduled_at)}, {count} {count === 1 ? "confirmado" : "confirmados"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>Nenhuma atividade marcada. Quando a staff criar um evento, ele aparece aqui.</Empty>
      )}
    </>
  );
}
