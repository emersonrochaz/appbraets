import { BADGES, type Badge } from "@/lib/blackjack/league";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SocialTabs } from "@/app/(app)/social/social-tabs";
import { TopBar } from "@/components/shell/top-bar";
import { Avatar, buttonClass, Empty, Notice, Panel, RoleBadge, ScBadge } from "@/components/ui";
import { onDate } from "@/lib/format";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AVAILABILITY_COLOR, AVAILABILITY_LABEL, isMemberRole, type ProfileDetails, type PublicUser } from "@/lib/types";
import { storyUrls, withMediaUrls } from "@/lib/posts";
import type { Highlight, Post } from "@/lib/types";
import { NewPostFab, PostGrid } from "./feed-list";
import { HighlightsRow } from "./highlights-row";
import { Ring } from "./stories/stories-tray";
import {
  BlockButton,
  FriendButton,
  GiftReceived,
  ProfileCounters,
  ReportButton,
  ShareProfile,
  StatusBubble,
  TestimonialOwnerActions,
  WithdrawTestimonial,
} from "./profile-client";
import { VisitTracker, WriteTestimonial } from "./social-client";
import { GiftArt, RarityTag } from "@/components/gift-art";

export type ProfileTab = "publicacoes" | "reels" | "marcacoes" | "presentes" | "depoimentos";

export const parseTab = (v: string | string[] | undefined): ProfileTab =>
  v === "presentes" || v === "depoimentos" || v === "reels" || v === "marcacoes" ? v : "publicacoes";

type GiftRow = {
  id: string;
  sent_at: string;
  message: string | null;
  is_favorite: boolean;
  is_hidden: boolean;
  name_snapshot: string | null;
  rarity_snapshot: string | null;
  category_snapshot: string | null;
  gifts_catalog: { name: string; emoji: string; rarity: string | null; category: string | null; thumb_path: string | null; asset_path: string | null } | null;
  sender: { nickname: string; username: string } | null;
};
type TestimonialRow = { id: string; content: string; created_at: string; status: "PENDING" | "APPROVED"; author: PublicUser | null };

/** Meu Perfil 2.0: cabeçalho com status, bio e contadores; abas Publicações, Reels, Marcações, Presentes e Depoimentos. */
export async function ProfileView({ username, tab: askedTab }: { username: string | null; tab: ProfileTab }) {
  let tab = askedTab;
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_details", { p_username: username ?? me.username });
  const p = data as ProfileDetails | null;
  if (!p) notFound();
  const isMe = p.id === me.id;
  const limited = p.limited && !isMe;
  if (limited) tab = "publicacoes";
  const base = isMe ? "/social/eu" : `/social/perfil/${p.username}`;

  const [{ data: gifts }, { data: testimonials }, { data: postRows }, { data: hlRows }, { data: badgeRows }] = await Promise.all([
    tab === "presentes"
      ? supabase
          .from("user_gifts")
          .select(
            "id, sent_at, message, is_favorite, is_hidden, name_snapshot, rarity_snapshot, category_snapshot, gifts_catalog(name, emoji, rarity, category, thumb_path, asset_path), sender:users!user_gifts_sender_id_fkey(nickname, username)",
          )
          .eq("receiver_id", p.id)
          .order("is_favorite", { ascending: false })
          .order("sent_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: null }),
    tab === "depoimentos"
      ? supabase
          .from("testimonials")
          .select("id, content, created_at, status, author:users!testimonials_author_id_fkey(id, nickname, username, avatar_url, role)")
          .eq("target_id", p.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null }),
    limited
      ? Promise.resolve({ data: null })
      : tab === "publicacoes"
        ? supabase.rpc("profile_posts", { p_user: p.id, p_limit: 30 })
        : tab === "reels"
          ? supabase.rpc("profile_reels", { p_user: p.id, p_limit: 30 })
          : tab === "marcacoes"
            ? supabase.rpc("profile_tagged", { p_user: p.id, p_limit: 30 })
            : Promise.resolve({ data: null }),
    limited ? Promise.resolve({ data: [] }) : supabase.rpc("user_highlights", { p_user: p.id }),
    supabase.rpc("league_badges", { p_user: p.id }),
  ]);
  const hl = (hlRows ?? []) as Highlight[];
  const covers = await storyUrls(supabase, hl.map((h) => h.cover_path));
  const highlights = hl.map((h) => ({ ...h, cover_url: h.cover_path ? covers.get(h.cover_path) : undefined }));
  const gridTab = tab === "publicacoes" || tab === "reels" || tab === "marcacoes" ? tab : null;
  const posts = gridTab ? await withMediaUrls(supabase, (postRows ?? []) as Post[], true) : [];

  const allTestimonials = (testimonials ?? []) as unknown as TestimonialRow[];
  const pending = allTestimonials.filter((t) => t.status === "PENDING");
  const approved = allTestimonials.filter((t) => t.status === "APPROVED");
  const giftRows = ((gifts ?? []) as unknown as GiftRow[]).filter((g) => isMe || !g.is_hidden);

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: "publicacoes", label: "Publicações" },
    { id: "reels", label: "Reels" },
    { id: "marcacoes", label: "Marcações" },
    { id: "presentes", label: "Presentes" },
    { id: "depoimentos", label: isMe && p.pending_testimonials ? `Depoimentos · ${p.pending_testimonials}` : "Depoimentos" },
  ];

  return (
    <>
      {!isMe ? <VisitTracker profileId={p.id} /> : null}
      <TopBar title={isMe ? "Meu perfil" : "Perfil"}>
        {isMe ? (
          <Link
            href="/social/eu/configuracoes"
            aria-label="Configurações"
            className="flex size-11 items-center justify-center rounded-full bg-uva text-texto-2"
          >
            <GearIcon />
          </Link>
        ) : null}
      </TopBar>
      {isMemberRole(me.role) ? <SocialTabs /> : null}

      <Panel className="flex flex-col items-center gap-3 text-center">
        <StatusBubble text={p.status_text} isMe={isMe} />
        <span className="relative">
          {p.has_story ? (
            <Link href={`/social/stories/${isMe ? "eu" : p.username}`} aria-label={`Ver story de ${p.nickname}`} className="block rounded-full">
              <Ring active seen={false} size={100}>
                <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={88} />
              </Ring>
            </Link>
          ) : (
            <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={88} />
          )}
          {p.availability && p.availability !== "INVISIBLE" ? (
            <span
              aria-hidden
              className="absolute bottom-1 right-1 size-4 rounded-full border-[3px] border-uva"
              style={{ background: AVAILABILITY_COLOR[p.availability] }}
            />
          ) : null}
        </span>
        <div className="flex flex-col items-center gap-1">
          <h2 className="font-display text-[28px] leading-none">{p.nickname}</h2>
          <span className="text-sm text-texto-3">
            @{p.username}
            {p.availability ? ` · ${AVAILABILITY_LABEL[p.availability]}` : ""}
          </span>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <RoleBadge role={p.role} />
          {p.server_mod_access ? <ScBadge /> : null}
          <span className="rounded-full bg-uva-clara px-2.5 py-0.5 text-[13px] font-bold text-texto-2">
            {p.group_name ? `Equipe ${p.group_name}` : "Sem equipe"}
          </span>
        </div>
        <LeagueBadges badges={(badgeRows ?? []) as Badge[]} />
        {p.bio ? <p className="whitespace-pre-line break-words text-texto-2">{p.bio}</p> : null}
        <ProfileLinks p={p} />

        {limited ? (
          <Notice>{p.nickname} deixou o perfil só para amigos. Peça amizade para ver as publicações, os stories e o resto do perfil.</Notice>
        ) : (
        <ProfileCounters
          posts={p.posts_total}
          friends={p.friends_total}
          visits={p.visits_total}
          newVisits={p.new_visits ?? 0}
          friendRequests={p.friend_requests ?? 0}
          isMe={isMe}
          postsHref={base}
          userId={p.id}
          username={p.username}
          meId={me.id}
        />
        )}

        {isMe ? (
          <div className="flex w-full gap-2">
            <Link href="/social/eu/editar" className={buttonClass("primario", "md", "flex-1")}>
              Editar perfil
            </Link>
            <ShareProfile username={p.username} nickname={p.nickname} />
          </div>
        ) : (
          <div className="flex w-full flex-col gap-2">
            {p.friendship !== "me" ? <FriendButton key={p.friendship} userId={p.id} nickname={p.nickname} state={p.friendship} /> : null}
            <div className="flex w-full gap-2">
              {p.allow_gifts ? (
                <Link href={`/social/presentes?para=${p.username}`} className={buttonClass("destaque", "md", "flex-1")}>
                  Mandar presente
                </Link>
              ) : null}
              {p.can_message ? (
                <Link href={`/social/chat/${p.username}`} className={buttonClass("contorno", "md", "flex-1")}>
                  Conversar
                </Link>
              ) : (
                <span className="flex flex-1 items-center justify-center rounded-full bg-uva-clara px-3 text-center text-xs text-texto-3">
                  Mensagens só de amigos
                </span>
              )}
            </div>
            <div className="flex w-full items-center gap-2">
              <ShareProfile username={p.username} nickname={p.nickname} />
              <ReportButton type="USER" targetId={p.id} label="Denunciar" className="flex-1 text-sm text-texto-3" />
              <BlockButton userId={p.id} nickname={p.nickname} className="flex-1 text-sm text-texto-3" />
            </div>
          </div>
        )}
      </Panel>

      {!limited ? <HighlightsRow highlights={highlights} isMe={isMe} /> : null}

      {!limited ? (
      <nav aria-label="Conteúdo do perfil" className="-mx-4 flex overflow-x-auto border-b border-uva-clara px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.id === "publicacoes" ? base : `${base}?aba=${t.id}`}
            scroll={false}
            aria-current={tab === t.id ? "page" : undefined}
            className={`flex-1 shrink-0 whitespace-nowrap border-b-2 px-2.5 pb-2.5 text-center text-sm font-bold no-underline ${
              tab === t.id ? "border-lilas text-texto" : "border-transparent text-texto-3"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      ) : null}

      {gridTab && !limited ? <PostGrid key={`${p.id}:${gridTab}`} initial={posts} userId={p.id} username={p.username} isMe={isMe} tab={gridTab} /> : null}
      {isMe ? <NewPostFab /> : null}

      {tab === "presentes" ? (
        giftRows.length ? (
          <ul className="grid grid-cols-3 gap-2">
            {giftRows.map((g) => {
              const name = g.name_snapshot ?? g.gifts_catalog?.name ?? "Presente";
              const rarity = g.rarity_snapshot ?? g.gifts_catalog?.rarity ?? null;
              const card = (
                <div className={`relative flex h-full flex-col items-center gap-1 rounded-2xl bg-uva p-2 text-center ${g.is_hidden ? "opacity-50" : ""}`}>
                  {g.is_favorite ? <span className="absolute right-1.5 top-1 z-[4] text-xs" aria-label="favorito">⭐</span> : null}
                  <GiftArt src={g.gifts_catalog?.thumb_path} emoji={g.gifts_catalog?.emoji} name={name} rarity={rarity} size="full" />
                  <span className="line-clamp-2 text-xs font-bold leading-4">{name}</span>
                  <RarityTag rarity={rarity} />
                  <span className="w-full truncate text-xs text-texto-2">de {g.sender?.nickname ?? "alguém"}</span>
                  {g.message ? <span className="line-clamp-2 w-full break-words text-[11px] italic text-texto-2">“{g.message}”</span> : null}
                  <span className="text-[11px] text-texto-3">{onDate(g.sent_at).replace(/^em /, "")}</span>
                  {g.is_hidden ? <span className="text-[11px] text-texto-3">escondido</span> : null}
                </div>
              );
              return (
                <li key={g.id}>
                  <GiftReceived
                    owner={isMe}
                    gift={{
                      id: g.id,
                      name,
                      emoji: g.gifts_catalog?.emoji ?? null,
                      rarity,
                      category: g.category_snapshot ?? g.gifts_catalog?.category ?? null,
                      image: g.gifts_catalog?.asset_path ?? g.gifts_catalog?.thumb_path ?? null,
                      sent_at: g.sent_at,
                      message: g.message,
                      is_favorite: g.is_favorite,
                      is_hidden: g.is_hidden,
                      sender: g.sender,
                    }}
                  >
                    {card}
                  </GiftReceived>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>{isMe ? "Os presentes que você receber aparecem aqui." : "Ainda sem presentes. Que tal mandar o primeiro?"}</Empty>
        )
      ) : null}

      {tab === "depoimentos" ? (
        <>
          {!isMe && p.allow_testimonials ? <WriteTestimonial targetId={p.id} targetName={p.nickname} /> : null}
          {!isMe && !p.allow_testimonials ? <p className="text-sm text-texto-3">{p.nickname} não está recebendo depoimentos novos.</p> : null}

          {pending.length ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-bold text-sol">{isMe ? "Esperando a sua aprovação" : "Aguardando aprovação"}</h3>
              <ul className="flex flex-col gap-2">
                {pending.map((t) => (
                  <TestimonialItem key={t.id} t={t}>
                    {isMe ? (
                      <TestimonialOwnerActions id={t.id} author={t.author?.nickname ?? "alguém"} pending />
                    ) : (
                      <span className="flex items-center justify-end gap-2 text-xs text-texto-3">
                        Só aparece quando {p.nickname} aprovar.
                        <WithdrawTestimonial id={t.id} />
                      </span>
                    )}
                  </TestimonialItem>
                ))}
              </ul>
            </section>
          ) : null}

          {approved.length ? (
            <ul className="flex flex-col gap-2">
              {approved.map((t) => (
                <TestimonialItem key={t.id} t={t}>
                  {isMe ? (
                    <TestimonialOwnerActions id={t.id} author={t.author?.nickname ?? "alguém"} pending={false} />
                  ) : t.author?.id !== me.id ? (
                    <span className="self-end">
                      <ReportButton type="TESTIMONIAL" targetId={t.id} />
                    </span>
                  ) : null}
                </TestimonialItem>
              ))}
            </ul>
          ) : pending.length === 0 ? (
            <Empty>Nenhum depoimento ainda.</Empty>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function TestimonialItem({ t, children }: { t: TestimonialRow; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 rounded-2xl bg-uva p-3">
      {t.author ? (
        <Link href={`/social/perfil/${t.author.username}`} className="shrink-0">
          <Avatar name={t.author.nickname} url={t.author.avatar_url} role={t.author.role} size={40} />
        </Link>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <strong className="truncate">{t.author?.nickname ?? "Perfil desativado"}</strong>
          <span className="shrink-0 text-xs text-texto-3">{onDate(t.created_at)}</span>
        </div>
        <p className="whitespace-pre-line break-words text-texto-2">{t.content}</p>
        {children}
      </div>
    </li>
  );
}

function ProfileLinks({ p }: { p: ProfileDetails }) {
  const items: { href?: string; label: string }[] = [];
  if (p.instagram) items.push({ href: `https://instagram.com/${p.instagram}`, label: `Instagram @${p.instagram}` });
  if (p.external_link) items.push({ href: p.external_link, label: p.external_link.replace(/^https?:\/\//, "").replace(/\/$/, "") });
  items.push({ label: `TAG ${p.game_tag}` });
  if (p.birthday) items.push({ label: `🎂 ${p.birthday}` });
  return (
    <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm">
      {items.map((it) => (
        <li key={it.label} className="max-w-full truncate">
          {it.href ? (
            <a href={it.href} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold">
              {it.label}
            </a>
          ) : (
            <span className="text-texto-3">{it.label}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function GearIcon() {
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

/** Conquistas da Liga BlackJack: título em destaque por alguns dias e o histórico (sem valor em pontos). */
function LeagueBadges({ badges }: { badges: Badge[] }) {
  if (!badges.length) return null;
  const title = badges.find((b) => b.title_active && (b.code === "ROYALTY" || b.code === "DIAMOND"));
  const codes = [...new Set(badges.map((b) => b.code))];
  return (
    <div className="flex flex-col items-center gap-1.5">
      {title ? (
        <span className="rounded-full bg-gradient-to-r from-sol to-[#ffe08a] px-3 py-1 text-sm font-bold text-tinta shadow-[0_0_18px_rgba(255,200,61,.45)]">
          {BADGES[title.code].icon} {BADGES[title.code].name}
          {title.season ? ` · ${title.season}` : ""}
        </span>
      ) : null}
      <Link href="/eventos/blackjack/conquistas" className="flex flex-wrap justify-center gap-1.5 no-underline" aria-label="Conquistas da Liga BlackJack">
        {codes.map((c) => {
          const n = badges.filter((b) => b.code === c).length;
          return (
            <span key={c} title={BADGES[c]?.name} className="rounded-full bg-sol/15 px-2 py-0.5 text-xs font-bold text-sol">
              {BADGES[c]?.icon} {BADGES[c]?.name}
              {n > 1 ? ` ×${n}` : ""}
            </span>
          );
        })}
      </Link>
    </div>
  );
}
