/**
 * Sunday City no Discord (Mural 2.0). Só leitura, pela API pública do Discord, sem bot e sem token.
 *
 * O que dá e o que não dá:
 * - O ID do servidor sai do convite público (GET /invites/playsundaycity): 1418588179732369534.
 * - A agenda completa (GET /guilds/{id}/scheduled-events) exige um bot dentro do servidor: 401 sem ele.
 * - Um evento por vez sai do mesmo convite com ?guild_scheduled_event_id=<id> (é o que o Discord usa
 *   para mostrar o cartão de um link discord.gg/playsundaycity?event=<id>). Por isso os eventos
 *   entram por link e depois são reconsultados um a um.
 */

export const SUNDAY_CITY_GUILD_ID = "1418588179732369534";
export const SUNDAY_CITY_INVITE = "playsundaycity";

/** 1 agendado, 2 acontecendo, 3 encerrado, 4 cancelado (mesmos números do Discord). */
export type OfficialStatus = 1 | 2 | 3 | 4;

export type Recurrence = {
  start: string;
  end?: string | null;
  frequency: number; // 0 anual, 1 mensal, 2 semanal, 3 diário
  interval: number;
  by_weekday?: number[] | null; // 0 = segunda … 6 = domingo
  by_n_weekday?: { n: number; day: number }[] | null;
  by_month?: number[] | null;
  by_month_day?: number[] | null;
  count?: number | null;
};

export type OfficialEvent = {
  id: string;
  guild_id: string;
  invite_code: string;
  name: string;
  description: string | null;
  name_pt: string | null;
  description_pt: string | null;
  image_hash: string | null;
  starts_at: string;
  ends_at: string | null;
  entity_type: number | null;
  location: string | null;
  status: OfficialStatus;
  removed_at: string | null;
  user_count: number | null;
  recurrence: Recurrence | null;
  synced_at: string | null;
  sync_failed_at: string | null;
  sync_error: string | null;
};

/** Link público do evento (abre o cartão do evento no Discord, mesmo para quem não está no servidor). */
export const discordEventUrl = (e: Pick<OfficialEvent, "id" | "invite_code">) =>
  `https://discord.gg/${e.invite_code}?event=${e.id}`;

export const officialImageUrl = (e: Pick<OfficialEvent, "id" | "image_hash">) =>
  e.image_hash ? `https://cdn.discordapp.com/guild-events/${e.id}/${e.image_hash}.png?size=1024` : null;

/** Lê um link de evento: discord.com/events/<servidor>/<evento>, discord.gg/<convite>?event=<id> ou só o ID. */
export function parseEventLink(input: string): { eventId: string; guildId?: string; invite?: string } | { error: string } {
  const raw = input.trim();
  if (/^[0-9]{15,22}$/.test(raw)) return { eventId: raw };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { error: "Isso não parece um link de evento do Discord." };
  }
  const host = url.hostname.toLowerCase().replace(/^(www|ptb|canary)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "discord.com" && parts[0] === "events" && /^[0-9]{15,22}$/.test(parts[1] ?? "") && /^[0-9]{15,22}$/.test(parts[2] ?? "")) {
    return { guildId: parts[1], eventId: parts[2] };
  }
  const event = url.searchParams.get("event");
  const invite = host === "discord.gg" ? parts[0] : (host === "discord.com" || host === "discordapp.com") && parts[0] === "invite" ? parts[1] : null;
  if (invite && event && /^[0-9]{15,22}$/.test(event) && /^[A-Za-z0-9-]{2,40}$/.test(invite)) return { invite, eventId: event };
  if (invite && !event) return { error: "Esse é um convite do servidor, sem evento. No Discord, abra o evento e use Compartilhar → Copiar link." };
  return { error: "Isso não parece um link de evento do Discord." };
}

type DiscordEvent = {
  id: string;
  guild_id: string;
  name: string;
  description?: string | null;
  scheduled_start_time: string;
  scheduled_end_time?: string | null;
  status: number;
  entity_type: number;
  entity_metadata?: { location?: string | null } | null;
  user_count?: number;
  image?: string | null;
  recurrence_rule?: Recurrence | null;
};

export type FetchResult =
  | { ok: true; event: Omit<OfficialEvent, "name_pt" | "description_pt" | "removed_at" | "synced_at" | "sync_failed_at" | "sync_error"> }
  | { ok: false; kind: "not_found" | "other_server" | "temporary"; message: string };

/** Consulta um evento pelo convite público. "not_found" = o Discord não mostra mais esse evento. */
export async function fetchOfficialEvent(eventId: string, invite = SUNDAY_CITY_INVITE): Promise<FetchResult> {
  const url = `https://discord.com/api/v10/invites/${encodeURIComponent(invite)}?with_counts=true&guild_scheduled_event_id=${eventId}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { "User-Agent": "BraetsApp (https://braets-phi.vercel.app, 1.0)" }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    } catch {
      return { ok: false, kind: "temporary", message: "O Discord não respondeu." };
    }
    if (res.status === 429) {
      const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
      const wait = Math.min(Math.max(body.retry_after ?? 1, 0.5), 5);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (res.status === 404) return { ok: false, kind: "temporary", message: "O convite público do servidor não respondeu (pode ter mudado)." };
    if (!res.ok) return { ok: false, kind: "temporary", message: `O Discord respondeu com erro ${res.status}.` };
    const data = (await res.json()) as { guild_id?: string; guild?: { id: string }; guild_scheduled_event?: DiscordEvent };
    const guild = data.guild_id ?? data.guild?.id;
    if (guild !== SUNDAY_CITY_GUILD_ID) return { ok: false, kind: "other_server", message: "Esse convite não é do servidor oficial do Sunday City." };
    const ev = data.guild_scheduled_event;
    if (!ev || ev.id !== eventId) return { ok: false, kind: "not_found", message: "O Discord não mostra esse evento (ele acabou, foi cancelado ou o link está errado)." };
    if (ev.guild_id !== SUNDAY_CITY_GUILD_ID) return { ok: false, kind: "other_server", message: "Esse evento não é do servidor oficial do Sunday City." };
    const status = ([1, 2, 3, 4].includes(ev.status) ? ev.status : 1) as OfficialStatus;
    return {
      ok: true,
      event: {
        id: ev.id,
        guild_id: ev.guild_id,
        invite_code: invite,
        name: ev.name.slice(0, 200),
        description: ev.description?.trim() || null,
        image_hash: ev.image ?? null,
        starts_at: ev.scheduled_start_time,
        ends_at: ev.scheduled_end_time ?? null,
        entity_type: ev.entity_type ?? null,
        location: ev.entity_metadata?.location?.trim() || null,
        status,
        user_count: typeof ev.user_count === "number" ? ev.user_count : null,
        recurrence: ev.recurrence_rule ?? null,
      },
    };
  }
  return { ok: false, kind: "temporary", message: "O Discord pediu para esperar (limite de consultas)." };
}

// ----------------------------------------------------------------- textos para a tela

const WEEKDAY = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

/** "Repete toda semana (sábado)", "Repete todo dia", … */
export function recurrenceText(r: Recurrence | null): string | null {
  if (!r) return null;
  const every = r.interval > 1 ? `a cada ${r.interval} ` : "";
  switch (r.frequency) {
    case 3:
      return r.interval > 1 ? `Repete a cada ${r.interval} dias` : "Repete todo dia";
    case 2: {
      const days = r.by_weekday?.length ? ` (${r.by_weekday.map((d) => WEEKDAY[d] ?? "").filter(Boolean).join(", ")})` : "";
      if (r.interval === 2) return `Repete a cada 2 semanas${days}`;
      return `Repete ${every ? `${every}semanas` : "toda semana"}${days}`;
    }
    case 1:
      return r.interval > 1 ? `Repete a cada ${r.interval} meses` : "Repete todo mês";
    case 0:
      return "Repete todo ano";
    default:
      return "Evento recorrente";
  }
}

export function placeText(e: Pick<OfficialEvent, "entity_type" | "location">): string {
  if (e.entity_type === 3) return e.location || "Fora do Discord";
  if (e.entity_type === 1) return "Palco no Discord do Sunday City";
  if (e.entity_type === 2) return "Canal de voz no Discord do Sunday City";
  return "Discord do Sunday City";
}

/** Onde o evento aparece no Mural. */
export type OfficialGroup = "now" | "next" | "done" | "canceled";
export function officialGroup(e: Pick<OfficialEvent, "status" | "starts_at" | "ends_at">, now = Date.now()): OfficialGroup {
  if (e.status === 4) return "canceled";
  if (e.status === 3) return "done";
  if (e.status === 2) return "now";
  // Agendado no Discord, mas o horário de fim já passou: tratamos como encerrado.
  if (e.ends_at && new Date(e.ends_at).getTime() < now) return "done";
  return "next";
}
