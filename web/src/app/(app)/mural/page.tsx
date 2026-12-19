import type { Metadata } from "next";
import { after } from "next/server";
import type { ReactNode } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, Badge, Empty, Notice, Panel, PillTabs } from "@/components/ui";
import { eventDate, timeAgo } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { officialGroup, type OfficialEvent, type OfficialGroup } from "@/lib/sunday-city";
import { SYNC_EVERY_SECONDS, syncOfficialEvents } from "@/lib/sunday-city-sync";
import { createClient } from "@/lib/supabase/server";
import { hasLeaderPowers, isStaffProfile, type PublicUser } from "@/lib/types";
import { AttendButton, CreateEventButton, EventMenu } from "./mural-client";
import { ImportOfficial, OfficialCard, RefreshOfficial } from "./official-client";

export const metadata: Metadata = { title: "Mural" };

type EventRow = {
  id: string;
  title: string;
  description: string;
  scheduled_at: string;
  status: "OPEN" | "CLOSED";
  event_attendances: { user_id: string; confirmed_at: string; users: PublicUser | null }[];
};

type Tab = "todos" | "braets" | "sunday";

export default async function MuralPage({ searchParams }: PageProps<"/mural">) {
  const profile = await requireMember();
  const { aba } = await searchParams;
  const tab: Tab = aba === "braets" || aba === "sunday" ? aba : "todos";
  const supabase = await createClient();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const [{ data }, { data: officialData }, { data: reminders }, { data: syncState }] = await Promise.all([
    tab === "sunday"
      ? Promise.resolve({ data: [] })
      : supabase
          .from("events")
          .select(
            "id, title, description, scheduled_at, status, event_attendances(user_id, confirmed_at, users(id, username, nickname, avatar_url, role))",
          )
          .gt("scheduled_at", new Date(nowMs - 12 * 3600 * 1000).toISOString())
          .order("scheduled_at", { ascending: true }),
    tab === "braets"
      ? Promise.resolve({ data: [] })
      : supabase
          .from("official_events")
          .select(
            "id, guild_id, invite_code, name, description, name_pt, description_pt, image_hash, starts_at, ends_at, entity_type, location, status, removed_at, user_count, recurrence, synced_at, sync_failed_at, sync_error",
          )
          // Encerrados e cancelados ficam 30 dias no Mural.
          .or(`status.in.(1,2),starts_at.gt.${new Date(nowMs - 30 * 86400 * 1000).toISOString()}`)
          .order("starts_at", { ascending: true })
          .limit(120),
    tab === "braets" ? Promise.resolve({ data: [] }) : supabase.from("official_event_reminders").select("event_id"),
    tab === "braets" ? Promise.resolve({ data: null }) : supabase.from("official_sync_state").select("last_run_at, last_ok_at, last_error").maybeSingle(),
  ]);

  // Dados velhos? Atualiza depois de responder (o cron de 5 min é o principal; isto cobre falhas dele).
  const official = (officialData ?? []) as OfficialEvent[];
  const lastRun = syncState?.last_run_at ? new Date(syncState.last_run_at).getTime() : 0;
  if (official.some((e) => e.status === 1 || e.status === 2) && nowMs - lastRun > SYNC_EVERY_SECONDS * 1000) {
    after(() => syncOfficialEvents().catch((e) => console.error("sunday-city sync", e)));
  }
  const remindedIds = new Set((reminders ?? []).map((r) => r.event_id as string));
  const byGroup = (g: OfficialGroup) => official.filter((e) => officialGroup(e, nowMs) === g);

  // Futuros (abertos ou encerrados) e os abertos que começaram nas últimas 12 h.
  const events = ((data ?? []) as unknown as EventRow[]).filter((e) => e.status === "OPEN" || e.scheduled_at > now);
  const upcoming = events.filter((e) => e.scheduled_at > now);
  const started = events.filter((e) => e.scheduled_at <= now);
  const canManage = hasLeaderPowers(profile) || profile.role === "ADMIN";
  const staff = isStaffProfile(profile);
  const officialCard = (e: OfficialEvent) => (
    <OfficialCard key={e.id} e={e} reminded={remindedIds.has(e.id)} canRemove={canManage} serverNow={nowMs} staff={staff} />
  );

  const card = (e: EventRow) => {
    const mine = e.event_attendances.some((a) => a.user_id === profile.id);
    const isFuture = e.scheduled_at > now;
    return (
      <Panel key={e.id}>
        <article id={`evento-${e.id}`} className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              {tab === "todos" ? (
                <span className="self-start rounded-full bg-sol/15 px-2.5 py-0.5 text-[13px] font-bold text-sol">Bræts</span>
              ) : null}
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

  const tabs = (
    <PillTabs
      label="Filtrar eventos"
      items={[
        { href: "/mural", label: "Todos", active: tab === "todos" },
        { href: "/mural?aba=braets", label: "Bræts", active: tab === "braets" },
        { href: "/mural?aba=sunday", label: "Sunday City", active: tab === "sunday" },
      ]}
    />
  );
  const section = (title: string, items: ReactNode[], hint?: ReactNode) =>
    items.length ? (
      <section className="flex flex-col gap-3" aria-label={title}>
        <h2 className="mt-2 flex items-baseline justify-between gap-2 text-lg font-bold">
          {title} <span className="text-sm font-normal text-texto-3">{items.length}</span>
        </h2>
        {hint}
        {items}
      </section>
    ) : null;

  const syncLine = (
    <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-texto-3">
      <span>
        {syncState?.last_error ? (
          <span className="text-sol">⚠ A última consulta ao Discord falhou ({syncState.last_error}). Mostrando os últimos dados válidos.</span>
        ) : syncState?.last_ok_at ? (
          `Conferido com o Discord ${timeAgo(syncState.last_ok_at, nowMs)} · atualiza a cada 5 min`
        ) : (
          "Atualiza com o Discord a cada 5 min"
        )}
      </span>
      {staff && official.length ? <RefreshOfficial /> : null}
    </div>
  );

  // ---------------------------------------------------------------- Sunday City
  if (tab === "sunday") {
    const now_ = byGroup("now");
    const next = byGroup("next");
    const done = byGroup("done").reverse();
    const canceled = byGroup("canceled").reverse();
    return (
      <>
        <LiveRefresh tables={["official_events"]} />
        <TopBar title="Mural" />
        {tabs}
        <Notice>
          Eventos oficiais do Discord do Sunday City, só para leitura. O Discord só libera a agenda completa de um servidor para um bot instalado nele, e o app
          não usa bot. Por isso cada evento entra aqui quando alguém da staff cola o link dele; daí em diante o app confere sozinho a cada 5 minutos.
        </Notice>
        {staff ? <ImportOfficial /> : null}
        {official.length ? syncLine : null}
        {official.length === 0 ? (
          <Empty>
            Nenhum evento do Sunday City no Mural ainda.{staff ? " Use “Importar evento do Discord” com o link de um evento." : " Quando a staff importar um, ele aparece aqui."}
          </Empty>
        ) : null}
        {section("Acontecendo agora", now_.map(officialCard))}
        {section("Próximos eventos", next.map(officialCard))}
        {section("Encerrados", done.map(officialCard))}
        {section("Cancelados", canceled.map(officialCard))}
      </>
    );
  }

  // ---------------------------------------------------------------- Bræts
  if (tab === "braets") {
    return (
      <>
        <LiveRefresh tables={["events", "event_attendances"]} />
        <TopBar title="Mural" />
        {tabs}
        {staff ? <CreateEventButton /> : null}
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

  // ---------------------------------------------------------------- Todos (família + oficiais, por horário)
  const nowItems = [
    ...started.map((e) => ({ at: e.scheduled_at, node: card(e) })),
    ...byGroup("now").map((e) => ({ at: e.starts_at, node: officialCard(e) })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const nextItems = [
    ...upcoming.map((e) => ({ at: e.scheduled_at, node: card(e) })),
    ...byGroup("next").map((e) => ({ at: e.starts_at, node: officialCard(e) })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  return (
    <>
      <LiveRefresh tables={["events", "event_attendances", "official_events"]} />
      <TopBar title="Mural" />
      {tabs}
      {staff ? <CreateEventButton /> : null}
      {nowItems.length + nextItems.length === 0 ? <Empty>Nenhum evento marcado por enquanto.</Empty> : null}
      {section("Acontecendo agora", nowItems.map((i) => i.node))}
      {section("Próximos eventos", nextItems.map((i) => i.node))}
    </>
  );
}
