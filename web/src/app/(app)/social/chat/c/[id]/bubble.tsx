"use client";
import Link from "next/link";
import { memo, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/ui";
import { hourMinute, URL_RE, type ChatMessage, type LinkPreview, type Receipt } from "@/lib/chat";
import { ROLE_COLOR, ROLE_LABEL } from "@/lib/types";
import { MediaBody, ReplyThumb, StickerBody } from "./media";
import { PollBody } from "./polls";
import { GiftBody } from "./gift-card";
import { StoryReplyBody } from "./story-reply";

const LONG_PRESS = 450;
const SWIPE = 64;

const MENTION_RE = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,50})/g;

/** Menções @usuário viram link para o perfil (o ponto final da frase fica fora). */
function withMentions(text: string, keyBase: number): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION_RE)) {
    const name = m[2].replace(/\.+$/, "");
    const at = (m.index ?? 0) + m[1].length;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <Link
        key={`${keyBase}-${at}`}
        href={`/social/perfil/${name}`}
        onClick={(e) => e.stopPropagation()}
        className="font-bold text-lilas no-underline [.bg-roxo_&]:text-white [.bg-roxo_&]:underline"
      >
        @{name}
      </Link>,
    );
    last = at + 1 + name.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Texto com links clicáveis (só http/https, abertos fora do app) e menções. */
export function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(...withMentions(text.slice(last, at), last));
    parts.push(
      <a key={at} href={m[0]} target="_blank" rel="noopener noreferrer nofollow ugc" className="break-all underline" onClick={(e) => e.stopPropagation()}>
        {m[0]}
      </a>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(...withMentions(text.slice(last), last));
  return <>{parts}</>;
}

/** Prévia de link (título, descrição e site; sem imagem de terceiros). */
export function LinkCard({ link, mine }: { link: LinkPreview; mine: boolean }) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      onClick={(e) => e.stopPropagation()}
      className={`mb-1 flex flex-col gap-0.5 rounded-lg border-l-4 px-2.5 py-1.5 text-left no-underline ${
        mine ? "border-white/70 bg-black/20 text-white" : "border-mar bg-noite/40 text-texto"
      }`}
    >
      {link.site ? <span className={`text-xs ${mine ? "text-white/75" : "text-texto-3"}`}>{link.site}</span> : null}
      <strong className="line-clamp-2 text-sm">{link.title}</strong>
      {link.description ? <span className={`line-clamp-2 text-xs ${mine ? "text-white/80" : "text-texto-2"}`}>{link.description}</span> : null}
    </a>
  );
}

export function ReceiptIcon({ state, className }: { state: Receipt; className?: string }) {
  const label = { pending: "Enviando", failed: "Não enviada", sent: "Enviada", delivered: "Entregue", read: "Lida" }[state];
  if (state === "pending") {
    return (
      <svg aria-label={label} role="img" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" strokeLinecap="round" />
      </svg>
    );
  }
  if (state === "failed") return <span aria-label={label} role="img" className="font-bold text-coral">!</span>;
  const double = state !== "sent";
  return (
    <svg
      aria-label={label}
      role="img"
      width={double ? 18 : 14}
      height="14"
      viewBox={double ? "0 0 30 24" : "0 0 24 24"}
      fill="none"
      stroke={state === "read" ? "#2CD3C4" : "currentColor"}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 13l5 5L20 6" />
      {double ? <path d="M13 17l1 1L26 6" /> : null}
    </svg>
  );
}

type Props = {
  m: ChatMessage;
  mine: boolean;
  group: boolean;
  firstOfRun: boolean;
  lastOfRun: boolean;
  receipt: Receipt | null;
  highlighted: boolean;
  onMenu: (m: ChatMessage) => void;
  onReply: (m: ChatMessage) => void;
  onJump: (id: string) => void;
  onReact: (m: ChatMessage, emoji: string) => void;
  onRetry: (m: ChatMessage) => void;
  /** Envio de arquivo em andamento (0–1). */
  progress?: number;
  onOpenMedia: (m: ChatMessage) => void;
  onCancelUpload: (m: ChatMessage) => void;
  /** Pode encerrar enquetes dos outros (administração). */
  isAdmin?: boolean;
  onPollVote?: (m: ChatMessage, options: number[]) => void;
  onPollClose?: (m: ChatMessage) => void;
};

/**
 * Balão: segurar (ou botão direito) abre o menu; arrastar para a direita responde;
 * tocar na citação vai até a original.
 */
export const Bubble = memo(function Bubble({ m, mine, group, firstOfRun, lastOfRun, receipt, highlighted, onMenu, onReply, onJump, onReact, onRetry, progress, onOpenMedia, onCancelUpload, isAdmin, onPollVote, onPollClose }: Props) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; t: number; swiping: boolean; cancelled: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Depois de segurar (menu) ou arrastar (responder), o "clique" que vem junto é ignorado. */
  const swallowClick = useRef(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, t: Date.now(), swiping: false, cancelled: false };
    clear();
    if (!m.deleted && !m.local) {
      timer.current = setTimeout(() => {
        if (start.current && !start.current.swiping) {
          start.current.cancelled = true;
          swallowClick.current = true;
          navigator.vibrate?.(10);
          onMenu(m);
        }
      }, LONG_PRESS);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.cancelled) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (Math.abs(mx) > 8 || Math.abs(my) > 8) clear();
    if (!s.swiping && mx > 12 && Math.abs(mx) > Math.abs(my) * 1.5 && !m.deleted && !m.local) s.swiping = true;
    if (s.swiping) setDx(Math.max(0, Math.min(mx, SWIPE + 16)));
  };
  const onPointerUp = () => {
    clear();
    const s = start.current;
    start.current = null;
    if (s?.swiping) swallowClick.current = true;
    if (s?.swiping && dx >= SWIPE) {
      navigator.vibrate?.(10);
      onReply(m);
    }
    setDx(0);
  };

  // Avisos do grupo ("Ana criou o grupo", "Bia saiu"): no meio, sem balão.
  if (m.kind === "SYSTEM") {
    return (
      <div id={`msg-${m.id}`} className="my-2 flex justify-center">
        <span className="max-w-[85%] rounded-xl bg-uva px-3 py-1.5 text-center text-xs text-texto-2">{m.content}</span>
      </div>
    );
  }

  const showName = group && !mine && firstOfRun;
  const sticker = m.kind === "STICKER" && !m.deleted;
  const media = !m.deleted && ["IMAGE", "VIDEO", "GIF", "FILE", "VOICE"].includes(m.kind);
  const radius = mine
    ? `rounded-2xl ${firstOfRun ? "rounded-tr-md" : ""}`
    : `rounded-2xl ${firstOfRun ? "rounded-tl-md" : ""}`;

  return (
    <div
      id={`msg-${m.id}`}
      className={`flex items-end gap-1.5 ${mine ? "justify-end" : ""} ${lastOfRun ? "mb-2" : "mb-0.5"} transition-colors ${highlighted ? "rounded-xl bg-lilas/20" : ""}`}
    >
      {group && !mine ? (
        <span className={`w-8 shrink-0 self-start ${firstOfRun ? "" : "invisible"}`}>
          <Avatar name={m.sender.nickname} url={m.sender.avatar_url} role={m.sender.role} size={32} />
        </span>
      ) : null}
      <div className={`relative flex max-w-[80%] flex-col ${mine ? "items-end" : "items-start"}`}>
        {dx > 0 ? (
          <span aria-hidden className="absolute -left-7 top-1/2 -translate-y-1/2 text-lg" style={{ opacity: Math.min(1, dx / SWIPE) }}>
            ↩️
          </span>
        ) : null}
        <div
          role="button"
          tabIndex={0}
          aria-haspopup="dialog"
          aria-label={`Mensagem de ${mine ? "você" : m.sender.nickname} às ${hourMinute(m.created_at)}. Segure para mais opções.`}
          onPointerDown={(e) => {
            swallowClick.current = false;
            onPointerDown(e);
          }}
          onClickCapture={(e) => {
            if (!swallowClick.current) return;
            swallowClick.current = false;
            e.preventDefault();
            e.stopPropagation();
          }}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => {
            e.preventDefault();
            if (!m.deleted && !m.local) onMenu(m);
          }}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !m.deleted && !m.local) {
              e.preventDefault();
              onMenu(m);
            }
          }}
          style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: "pan-y", WebkitTouchCallout: "none" }}
          className={`select-none text-[15px] leading-snug outline-none ${
            sticker ? "bg-transparent text-texto" : `${radius} ${mine ? "bg-roxo text-white" : "bg-uva text-texto"} ${media ? "p-1" : "px-2.5 pb-1 pt-1.5"}`
          } ${dx ? "" : "transition-transform"}`}
        >
          {showName ? (
            <span className={`mb-0.5 flex items-center gap-1.5 text-[13px] font-bold ${media || sticker ? "px-1.5 pt-0.5" : ""}`} style={{ color: ROLE_COLOR[m.sender.role] }}>
              <span className="truncate">{m.sender.nickname}</span>
              <span className="shrink-0 text-[11px] font-semibold opacity-80">{ROLE_LABEL[m.sender.role]}</span>
            </span>
          ) : null}
          {m.forwarded && !m.deleted ? <span className="mb-0.5 block text-xs italic opacity-80">↪ Encaminhada</span> : null}
          {m.reply && !m.deleted ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJump(m.reply!.id);
              }}
              className={`mb-1 flex w-full min-w-40 items-center gap-2 rounded-lg border-l-4 py-1 pl-2 pr-1 text-left text-[13px] ${
                mine ? "border-white/70 bg-black/20" : "border-lilas bg-black/25"
              }`}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <strong className="truncate">{m.reply.sender_id === m.sender.id && mine ? "Você" : m.reply.sender_nickname}</strong>
                <span className="line-clamp-2 opacity-85">{m.reply.deleted ? "Mensagem apagada" : quoteText(m.reply)}</span>
              </span>
              {!m.reply.deleted ? <ReplyThumb kind={m.reply.kind} metadata={m.reply.metadata} size={40} /> : null}
            </button>
          ) : null}
          {m.deleted ? (
            <p className="italic opacity-75">🚫 Mensagem apagada</p>
          ) : m.kind === "TEXT" ? (
            <>
              {(m.metadata as { link?: LinkPreview } | null)?.link ? <LinkCard link={(m.metadata as { link: LinkPreview }).link} mine={mine} /> : null}
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                <RichText text={m.content ?? ""} />
              </p>
            </>
          ) : m.kind === "GIFT" ? (
            <GiftBody m={m} mine={mine} />
          ) : m.kind === "STORY_REPLY" ? (
            <StoryReplyBody m={m} mine={mine} />
          ) : m.kind === "POLL" && onPollVote && onPollClose ? (
            <PollBody m={m} mine={mine} canClose={mine || !!isAdmin} onVote={onPollVote} onClose={onPollClose} />
          ) : sticker ? (
            <StickerBody m={m} onOpen={onOpenMedia} />
          ) : media ? (
            <>
              <MediaBody m={m} progress={progress} onOpen={onOpenMedia} onCancel={onCancelUpload} />
              {m.content ? (
                <p className="whitespace-pre-wrap break-words px-1.5 pt-1 [overflow-wrap:anywhere]">
                  <RichText text={m.content} />
                </p>
              ) : null}
            </>
          ) : (
            <p className="italic opacity-80">{previewKind(m.kind)}</p>
          )}
          <span
            className={`flex items-center gap-1 text-[11px] ${
              sticker
                ? "ml-auto mt-0.5 w-fit rounded-full bg-noite/70 px-1.5 py-0.5 text-texto-2"
                : `float-right ml-2 mt-1 translate-y-0.5 ${mine ? "text-white/75" : "text-texto-3"}`
            } ${media ? "px-1.5" : ""}`}
          >
            {m.pinned ? <span aria-label="fixada">📌</span> : null}
            {m.favorite ? <span aria-label="favorita">⭐</span> : null}
            {m.edited_at && !m.deleted ? <span>editada</span> : null}
            {hourMinute(m.created_at)}
            {mine && receipt ? <ReceiptIcon state={receipt} /> : null}
          </span>
        </div>
        {m.local === "failed" ? (
          <button type="button" onClick={() => onRetry(m)} className="mt-0.5 text-xs font-bold text-coral">
            Não enviada. Tocar para tentar de novo
          </button>
        ) : null}
        {m.reactions.length ? (
          <div className={`-mt-1.5 flex flex-wrap gap-1 ${mine ? "justify-end pr-1" : "pl-1"}`}>
            {m.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReact(m, r.mine ? "" : r.emoji)}
                title={r.users.join(", ")}
                aria-label={`${r.emoji} ${r.count}: ${r.users.join(", ")}${r.mine ? ". Toque para tirar a sua." : ""}`}
                className={`flex h-6 items-center gap-0.5 rounded-full border px-1.5 text-[13px] ${
                  r.mine ? "border-lilas bg-roxo/40" : "border-noite bg-uva-clara"
                }`}
              >
                {r.emoji}
                {r.count > 1 ? <span className="text-[11px] text-texto-2">{r.count}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
});

/** Texto curto de uma mensagem citada: o texto, ou o tipo (com o nome da figurinha). */
export function quoteText(q: { kind: ChatMessage["kind"]; content: string | null; metadata?: unknown }) {
  if (q.content) return q.content;
  const meta = q.metadata as { label?: string; name?: string } | null | undefined;
  if (q.kind === "GIFT" && meta?.name) return `🎁 Presente · ${meta.name}`;
  if (q.kind === "STORY_REPLY") return q.content ? `Story · ${q.content}` : "Resposta a um story";
  const label = q.kind === "STICKER" ? meta?.label : null;
  return label ? `Figurinha · ${label}` : previewKind(q.kind);
}

export function previewKind(kind: ChatMessage["kind"]) {
  return (
    {
      TEXT: "",
      IMAGE: "📷 Foto",
      VIDEO: "🎬 Vídeo",
      FILE: "📄 Documento",
      VOICE: "🎤 Mensagem de voz",
      GIF: "GIF",
      STICKER: "Figurinha",
      POLL: "📊 Enquete",
      GIFT: "🎁 Presente",
      STORY_REPLY: "Resposta a um story",
      SYSTEM: "",
    } as const
  )[kind];
}
