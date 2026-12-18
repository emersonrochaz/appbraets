import type { Metadata } from "next";
import { LiveRefresh } from "@/components/live-refresh";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Badge, Empty, Panel } from "@/components/ui";
import { eventDate } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasLeaderPowers, isStaffProfile, type PublicUser } from "@/lib/types";
import { AttendButton, CreateEventButton, EventMenu } from "./mural-client";

export const metadata: Metadata = { title: "Mural" };

type EventRow = {
  id: string;
  title: string;
  description: string;
  scheduled_at: string;
  status: "OPEN" | "CLOSED";
  event_attendances: { user_id: string; confirmed_at: string; users: PublicUser | null }[];
};

export default async function MuralPage() {
  const profile = await requireMember();
  const supabase = await createClient();
  const now = new Date().toISOString();
  const { data } = await supabase
    .from("events")
    .select(
      "id, title, description, scheduled_at, status, event_attendances(user_id, confirmed_at, users(id, username, nickname, avatar_url, role))",
    )
    .gt("scheduled_at", new Date(new Date().getTime() - 12 * 3600 * 1000).toISOString())
    .order("scheduled_at", { ascending: true });

  // Futuros (abertos ou encerrados) e os abertos que começaram nas últimas 12 h.
  const events = ((data ?? []) as unknown as EventRow[]).filter((e) => e.status === "OPEN" || e.scheduled_at > now);
  const upcoming = events.filter((e) => e.scheduled_at > now);
  const started = events.filter((e) => e.scheduled_at <= now);
  const canManage = hasLeaderPowers(profile) || profile.role === "ADMIN";

  const card = (e: EventRow) => {
    const mine = e.event_attendances.some((a) => a.user_id === profile.id);
    const isFuture = e.scheduled_at > now;
    return (
      <Panel key={e.id}>
        <article id={`evento-${e.id}`} className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-[22px] leading-tight">{e.title}</h2>
              <span className="text-sm text-texto-2">{eventDate(e.scheduled_at)}</span>
            </div>
            <div className="flex items-center gap-1">
              {e.status === "CLOSED" ? <Badge color="#9E92C4">Encerrado</Badge> : !isFuture ? <Badge color="#2CD3C4">Começou</Badge> : null}
              {canManage ? <EventMenu id={e.id} title={e.title} open={e.status === "OPEN"} /> : null}
            </div>
          </div>
          <p className="whitespace-pre-line text-texto-2">{e.description}</p>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-bold">
              {e.event_attendances.length} {e.event_attendances.length === 1 ? "confirmado" : "confirmados"}
            </span>
            {e.event_attendances.length ? (
              <ul className="flex flex-wrap gap-2">
                {e.event_attendances
                  .filter((a) => a.users)
                  .map((a) => (
                    <li key={a.user_id} className="flex items-center gap-1.5 rounded-full bg-uva-clara py-1 pl-1 pr-3 text-sm">
                      <Avatar name={a.users!.nickname} url={a.users!.avatar_url} role={a.users!.role} size={32} />
                      {a.users!.nickname}
                    </li>
                  ))}
              </ul>
            ) : null}
          </div>
          {e.status === "OPEN" && isFuture ? (
            <AttendButton eventId={e.id} confirmed={mine} gems={profile.gems_count} />
          ) : null}
        </article>
      </Panel>
    );
  };

  return (
    <>
      <LiveRefresh tables={["events", "event_attendances"]} />
      <TopBar title="Mural" />
      {isStaffProfile(profile) ? <CreateEventButton /> : null}
      {upcoming.length ? upcoming.map(card) : <Empty>Nenhum evento marcado por enquanto.</Empty>}
      {started.length ? (
        <>
          <h2 className="mt-2 text-lg font-bold">Em andamento</h2>
          {started.map(card)}
        </>
      ) : null}
    </>
  );
}
