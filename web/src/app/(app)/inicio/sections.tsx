import { num, type LeagueHome } from "@/lib/blackjack/league";
import Link from "next/link";
import { GiftArt } from "@/components/gift-art";
import { Avatar, Badge, DateBlock, Empty } from "@/components/ui";
import { dateBlock, eventDate, time, timeAgo } from "@/lib/format";
import { BLACKJACK_TEAM_LIMIT } from "@/lib/event-modules";
import { withMediaUrls } from "@/lib/posts";
import { officialImageUrl, type OfficialEvent } from "@/lib/sunday-city";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile, Post, Role } from "@/lib/types";
import { AttendButton } from "../mural/mural-client";
import { HubSection, RetryCard } from "./hub-client";

/** Esqueleto das seções que carregam depois do cabeçalho, check-in e ciclo. */
export function SectionSkeleton({ title, tall }: { title: string; tall?: boolean }) {
  return (
    <div className="flex flex-col gap-2.5" aria-busy="true" aria-label={`Carregando ${title}`}>
      <span className="h-6 w-40 animate-pulse rounded-lg bg-uva motion-reduce:animate-none" />
      <span className={`${tall ? "h-44" : "h-24"} animate-pulse rounded-3xl bg-uva motion-reduce:animate-none`} />
    </div>
  );
}

// ---------------------------------------------------------------- Próximos eventos

type EventRow = { id: string; title: string; scheduled_at: string; event_attendances: { user_id: string }[] };

/** Eventos internos (Mural) e oficiais do Sunday City (só os que a staff importou; a sincronização é a do Mural). */
export async function EventsSection({ profile }: { profile: MyProfile }) {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const [internal, official] = await Promise.all([
    supabase
      .from("events")
      .select("id, title, scheduled_at, event_attendances(user_id)")
      .eq("status", "OPEN")
      .gt("scheduled_at", now)
      .order("scheduled_at", { ascending: true })
      .limit(3),
    supabase
      .from("official_events")
      .select("id, name, name_pt, image_hash, starts_at, status, user_count")
      .in("status", [1, 2])
      .is("removed_at", null)
      .order("starts_at", { ascending: true })
      .limit(3),
  ]);
  const failed = !!internal.error;
  const events = (internal.data ?? []) as unknown as EventRow[];
  const officials = (official.data ?? []) as Pick<OfficialEvent, "id" | "name" | "name_pt" | "image_hash" | "starts_at" | "status" | "user_count">[];

  return (
    <HubSection
      id="eventos"
      title="Próximos eventos"
      aside={
        <Link href="/mural" className="text-sm font-bold">
          Ver agenda
        </Link>
      }
    >
      {failed ? <RetryCard what="os eventos" /> : null}
      {!failed && !events.length && !officials.length ? (
        <Empty>Nenhum evento marcado. Quando a staff criar um evento ou importar um do Sunday City, ele aparece aqui.</Empty>
      ) : null}
      {events.map((e) => {
        const confirmed = e.event_attendances.some((a) => a.user_id === profile.id);
        const count = e.event_attendances.length;
        return (
          <article key={e.id} className="flex flex-col gap-3 rounded-3xl bg-uva p-4">
            <div className="flex items-center gap-3">
              <DateBlock {...dateBlock(e.scheduled_at)} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Badge color="var(--color-lilas)">Família Bræts</Badge>
                <Link href={`/mural#evento-${e.id}`} className="truncate font-bold text-texto! no-underline">
                  {e.title}
                </Link>
                <span className="text-sm text-texto-2" title={eventDate(e.scheduled_at)}>
                  {time(e.scheduled_at)} · {count} {count === 1 ? "confirmado" : "confirmados"}
                </span>
              </div>
            </div>
            <AttendButton eventId={e.id} confirmed={confirmed} gems={profile.gems_count} />
          </article>
        );
      })}
      {officials.map((e) => {
        const img = officialImageUrl(e);
        return (
          <Link
            key={e.id}
            href={`/mural?aba=sunday#oficial-${e.id}`}
            className="flex flex-col overflow-hidden rounded-3xl bg-uva text-texto! no-underline"
          >
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img} alt="" loading="lazy" decoding="async" className="aspect-[2.4/1] w-full object-cover" />
            ) : null}
            <div className="flex items-center gap-3 p-4">
              <DateBlock {...dateBlock(e.starts_at)} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <Badge color="var(--color-mar)">{e.status === 2 ? "Acontecendo agora · Sunday City" : "Oficial · Sunday City"}</Badge>
                <strong className="truncate">{e.name_pt ?? e.name}</strong>
                <span className="text-sm text-texto-2">
                  {time(e.starts_at)}
                  {e.user_count ? ` · ${e.user_count} ${e.user_count === 1 ? "interessado" : "interessados"} no Discord` : ""}
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </HubSection>
  );
}

// ---------------------------------------------------------------- Minha equipe

type Mate = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role };

/** Equipe do BlackJack: a staff define (Eventos → BlackJack → Gerenciar). Pontuação de equipe ainda não existe. */
export async function TeamSection({ profile, league }: { profile: MyProfile; league: LeagueHome | null }) {
  if (!profile.blackjack_group_id || !profile.group_name) {
    return (
      <HubSection id="equipe" title="Minha equipe">
        <div className="flex flex-col gap-1 rounded-3xl bg-uva p-4">
          <strong>Você ainda está sem equipe</strong>
          <p className="text-sm text-texto-2">Fale com o Líder ou um Admin: eles colocam você numa equipe do BlackJack.</p>
        </div>
      </HubSection>
    );
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("users")
    .select("id, username, nickname, avatar_url, role")
    .eq("blackjack_group_id", profile.blackjack_group_id)
    .eq("is_active", true)
    .not("role", "in", "(WAITLIST,ALLY)")
    .order("nickname");
  const mates = (data ?? []) as Mate[];
  return (
    <HubSection
      id="equipe"
      title="Minha equipe"
      aside={
        <Link href="/eventos/blackjack" className="text-sm font-bold">
          Abrir
        </Link>
      }
    >
      {error ? (
        <RetryCard what="a sua equipe" />
      ) : (
        <Link href="/eventos/blackjack" className="flex flex-col gap-3 rounded-3xl bg-uva p-4 text-texto! no-underline">
          <div className="flex items-baseline justify-between gap-2">
            <strong className="font-display text-2xl">{profile.group_name}</strong>
            <span className="text-sm text-texto-2">
              {mates.length} de {BLACKJACK_TEAM_LIMIT}
            </span>
          </div>
          {league?.team?.position && league.season ? (
            <span className="flex items-center justify-between rounded-2xl bg-roxo/25 px-3 py-2 text-sm">
              <span>
                🏆 Liga · {league.season.name}
                {league.me?.group_id !== profile.blackjack_group_id && league.team ? ` (${league.team.name})` : ""}
              </span>
              <strong className="text-sol">
                {league.team.position}º · índice {num(league.team.index)}
              </strong>
            </span>
          ) : null}
          <ul className="flex flex-wrap gap-3">
            {mates.map((m) => (
              <li key={m.id} className="flex w-16 flex-col items-center gap-1 text-center">
                <Avatar name={m.nickname} url={m.avatar_url} role={m.role} size={48} />
                <span className="w-full truncate text-xs">{m.id === profile.id ? "Você" : m.nickname}</span>
              </li>
            ))}
          </ul>
        </Link>
      )}
    </HubSection>
  );
}

// ---------------------------------------------------------------- Últimas do feed (horizontal)

/** Últimas publicações com foto, em fila horizontal; a regra de quem vê o quê é a do feed. */
export async function FeedStripSection() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("feed", { p_scope: "ALL", p_limit: 12 });
  const posts = await withMediaUrls(supabase, (data ?? []) as Post[], true);
  return (
    <HubSection
      id="feed"
      title="Últimas do feed"
      aside={
        <Link href="/social" className="text-sm font-bold">
          Ver tudo
        </Link>
      }
    >
      {error ? (
        <RetryCard what="o feed" />
      ) : posts.length ? (
        <ul className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {posts.map((p) => (
            <li key={p.id} className="w-36 shrink-0 snap-start">
              <Link href={p.kind === "REEL" ? `/social/reels?id=${p.id}` : `/social/post/${p.id}`} className="flex flex-col gap-1.5 text-texto! no-underline">
                <span className="relative block aspect-[4/5] overflow-hidden rounded-2xl bg-uva">
                  {p.media[0]?.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.media[0].thumb} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                  ) : (
                    <span className="line-clamp-6 block p-3 text-sm text-texto-2">{p.caption}</span>
                  )}
                  {p.media.length > 1 ? (
                    <span className="absolute right-1.5 top-1.5 rounded-full bg-noite/70 px-1.5 text-[11px] font-bold">1/{p.media.length}</span>
                  ) : null}
                  {p.kind === "REEL" ? (
                    <span className="absolute right-1.5 top-1.5 rounded-full bg-noite/70 px-1.5 text-[11px] font-bold">🎬 Reel</span>
                  ) : null}
                  <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-noite/90 to-transparent px-2 pb-1.5 pt-5 text-[11px]">
                    <span>♥ {p.likes}</span>
                    <span>💬 {p.comments}</span>
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Avatar name={p.author.nickname} url={p.author.avatar_url} role={p.author.role} size={22} />
                  <span className="truncate text-xs font-bold">{p.author.nickname}</span>
                </span>
              </Link>
            </li>
          ))}
          <li className="w-28 shrink-0 snap-start">
            <Link href="/social/publicar" className="flex aspect-[4/5] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-borda text-sm font-bold text-lilas no-underline">
              <span className="text-2xl" aria-hidden>
                +
              </span>
              Publicar
            </Link>
          </li>
        </ul>
      ) : (
        <Empty action={<Link href="/social/publicar" className="font-bold">Fazer a primeira publicação</Link>}>Ainda não há publicações no feed.</Empty>
      )}
    </HubSection>
  );
}

// ---------------------------------------------------------------- Destaques da comunidade

type Highlight = {
  kind: "GIFT" | "JOINED" | "CYCLE";
  happened_at: string;
  actor_username: string | null;
  actor_nickname: string | null;
  actor_avatar_url: string | null;
  actor_role: Role | null;
  target_username: string | null;
  target_nickname: string | null;
  title: string;
  rarity: string | null;
  image: string | null;
};

/** Só o que já é público no app: presentes não escondidos, quem entrou na família e ciclos completos. */
export async function HighlightsSection() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hub_highlights", { p_limit: 6 });
  const list = (data ?? []) as Highlight[];
  return (
    <HubSection
      id="destaques"
      title="Destaques da comunidade"
      aside={
        <Link href="/social" className="text-sm font-bold">
          Social
        </Link>
      }
    >
      {error ? (
        <RetryCard what="os destaques" />
      ) : list.length ? (
        <ul className="flex flex-col gap-2">
          {list.map((h, i) => (
            <li key={`${h.kind}-${h.happened_at}-${i}`} className="flex items-center gap-3 rounded-2xl bg-uva p-3">
              {h.kind === "GIFT" ? (
                <GiftArt src={h.image} name={h.title} rarity={h.rarity} size={48} effects={false} />
              ) : h.kind === "JOINED" && h.actor_nickname ? (
                <Avatar name={h.actor_nickname} url={h.actor_avatar_url} role={h.actor_role ?? undefined} size={48} />
              ) : (
                <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sol/15 text-2xl">
                  🏆
                </span>
              )}
              <p className="min-w-0 flex-1 text-sm leading-snug">
                {h.kind === "GIFT" ? (
                  <>
                    <Link href={`/social/perfil/${h.actor_username}`} className="font-bold">{h.actor_nickname}</Link> enviou{" "}
                    <strong>{h.title}</strong> para{" "}
                    <Link href={`/social/perfil/${h.target_username}?aba=presentes`} className="font-bold">{h.target_nickname}</Link>
                  </>
                ) : h.kind === "JOINED" ? (
                  <>
                    <Link href={`/social/perfil/${h.actor_username}`} className="font-bold">{h.actor_nickname}</Link> entrou na Família Bræts
                    {h.title === "Aliado" ? " como Aliado" : ""}. Dê as boas-vindas!
                  </>
                ) : (
                  <>
                    <strong className="text-sol">Ciclo da {h.title} completo!</strong> A família achou os 20 boxes.
                  </>
                )}
                <span className="block text-xs text-texto-3">{timeAgo(h.happened_at)}</span>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Os presentes, as chegadas na família e os ciclos completos aparecem aqui.</Empty>
      )}
    </HubSection>
  );
}
