"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EmojiPicker, rememberEmoji } from "@/components/emoji-picker";
import { errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, Field, RoleBadge, Spinner, textareaClass } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { ChatListItem, ChatMessage, ConversationHeader } from "@/lib/chat";
import { AVAILABILITY_LABEL, type Role, type ShownAvailability } from "@/lib/types";
import { previewKind } from "./bubble";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const EDIT_WINDOW = 15 * 60_000;
const DELETE_WINDOW = 2 * 24 * 3600_000;

export const canEdit = (m: ChatMessage, meId: string) =>
  m.sender.id === meId && m.kind === "TEXT" && !m.deleted && Date.now() - Date.parse(m.created_at) < EDIT_WINDOW;

export const canDeleteForAll = (m: ChatMessage, meId: string, isAdmin: boolean) =>
  !m.deleted && (m.sender.id === meId ? Date.now() - Date.parse(m.created_at) < DELETE_WINDOW : isAdmin);

type Action = { label: string; icon: string; onClick: () => void; danger?: boolean };

/** Menu ao segurar a mensagem: reações no topo e as ações que valem para ela. */
export function MessageMenu({
  m,
  meId,
  header,
  onClose,
  onReact,
  onReply,
  onCopy,
  onForward,
  onFavorite,
  onEdit,
  onPin,
  onInfo,
  onReport,
  onDelete,
}: {
  m: ChatMessage | null;
  meId: string;
  header: ConversationHeader;
  onClose: () => void;
  onReact: (m: ChatMessage, emoji: string) => void;
  onReply: (m: ChatMessage) => void;
  onCopy: (m: ChatMessage) => void;
  onForward: (m: ChatMessage) => void;
  onFavorite: (m: ChatMessage) => void;
  onEdit: (m: ChatMessage) => void;
  onPin: (m: ChatMessage) => void;
  onInfo: (m: ChatMessage) => void;
  onReport: (m: ChatMessage) => void;
  onDelete: (m: ChatMessage) => void;
}) {
  const [more, setMore] = useState(false);
  const open = m !== null;
  const mine = m?.sender.id === meId;
  const myReaction = m?.reactions.find((r) => r.mine)?.emoji;
  const actions: Action[] = !m
    ? []
    : ([
        header.can_post ? { label: "Responder", icon: "↩️", onClick: () => onReply(m) } : null,
        m.kind === "TEXT" && m.content ? { label: "Copiar texto", icon: "📋", onClick: () => onCopy(m) } : null,
        m.kind !== "POLL" ? { label: "Encaminhar", icon: "↪️", onClick: () => onForward(m) } : null,
        { label: m.favorite ? "Tirar das favoritas" : "Favoritar", icon: "⭐", onClick: () => onFavorite(m) },
        canEdit(m, meId) ? { label: "Editar", icon: "✏️", onClick: () => onEdit(m) } : null,
        header.kind === "DIRECT" || header.is_admin ? { label: m.pinned ? "Desafixar" : "Fixar no topo", icon: "📌", onClick: () => onPin(m) } : null,
        mine ? { label: "Dados da mensagem", icon: "ℹ️", onClick: () => onInfo(m) } : null,
        !mine ? { label: "Denunciar", icon: "🚩", onClick: () => onReport(m), danger: true } : null,
        { label: "Apagar", icon: "🗑️", onClick: () => onDelete(m), danger: true },
      ].filter(Boolean) as Action[]);

  const react = (e: string) => {
    if (!m) return;
    rememberEmoji(e);
    onReact(m, myReaction === e ? "" : e);
    setMore(false);
    onClose();
  };

  return (
    <Sheet open={open} onClose={() => { setMore(false); onClose(); }} title="Mensagem">
      {m ? (
        <>
          <p className="line-clamp-3 rounded-xl bg-uva-clara px-3 py-2 text-sm text-texto-2">
            <strong className="text-texto">{mine ? "Você" : m.sender.nickname}: </strong>
            {m.content ?? previewKind(m.kind)}
          </p>
          <div className="flex items-center justify-between gap-1" role="group" aria-label="Reagir">
            {QUICK_REACTIONS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => react(e)}
                aria-label={`Reagir com ${e}`}
                aria-pressed={myReaction === e}
                className={`flex size-11 items-center justify-center rounded-full text-2xl ${myReaction === e ? "bg-roxo" : "bg-uva-clara"}`}
              >
                {e}
              </button>
            ))}
            <button type="button" onClick={() => setMore((v) => !v)} aria-label="Mais emojis" aria-expanded={more} className="flex size-11 items-center justify-center rounded-full bg-uva-clara text-xl">
              ＋
            </button>
          </div>
          {more ? <EmojiPicker onPick={react} /> : null}
          <ul className="flex flex-col">
            {actions.map((a) => (
              <li key={a.label}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    a.onClick();
                  }}
                  className={`flex min-h-12 w-full items-center gap-3 border-b border-uva-clara px-1 text-left ${a.danger ? "text-coral" : ""}`}
                >
                  <span aria-hidden className="w-6 text-center">{a.icon}</span>
                  {a.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Sheet>
  );
}

export function DeleteSheet({
  m,
  meId,
  isAdmin,
  onClose,
  onDelete,
}: {
  m: ChatMessage | null;
  meId: string;
  isAdmin: boolean;
  onClose: () => void;
  onDelete: (m: ChatMessage, forAll: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState<"me" | "all" | null>(null);
  const forAll = m ? canDeleteForAll(m, meId, isAdmin) : false;
  const other = m && m.sender.id !== meId;
  const run = async (all: boolean) => {
    if (!m) return;
    setBusy(all ? "all" : "me");
    await onDelete(m, all);
    setBusy(null);
    onClose();
  };
  return (
    <Sheet open={m !== null} onClose={onClose} title="Apagar mensagem?">
      <p className="text-texto-2">
        {forAll
          ? other
            ? "Como administração do grupo, você pode apagar para todos. Fica registrado quem apagou."
            : "Apagar para todos deixa o aviso “Mensagem apagada” no lugar."
          : "Ela some só para você."}
      </p>
      <div className="flex flex-col gap-2">
        {forAll ? (
          <Button variant="destrutivo" loading={busy === "all"} onClick={() => run(true)}>
            Apagar para todos
          </Button>
        ) : null}
        <Button variant={forAll ? "contorno" : "destrutivo"} loading={busy === "me"} onClick={() => run(false)}>
          Apagar para mim
        </Button>
        <Button variant="fantasma" onClick={onClose}>
          Voltar
        </Button>
      </div>
    </Sheet>
  );
}

/** Encaminhar para até 5 conversas. */
export function ForwardSheet({ m, currentId, onClose }: { m: ChatMessage | null; currentId: string; onClose: () => void }) {
  const [list, setList] = useState<ChatListItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const open = m !== null;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("chat_list")
      .then(({ data }) => alive && setList(((data ?? []) as ChatListItem[]).filter((c) => !c.archived)));
    return () => {
      alive = false;
    };
  }, [open]);

  const close = () => {
    setPicked([]);
    onClose();
  };
  const send = async () => {
    if (!m) return;
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("forward_message", { p_id: m.id, p_convs: picked });
    setBusy(false);
    if (error) return toast(errorMessage(error), "erro");
    toast(picked.length === 1 ? "Mensagem encaminhada" : `Encaminhada para ${picked.length} conversas`);
    close();
  };

  return (
    <Sheet open={open} onClose={close} title="Encaminhar para…">
      {list === null ? (
        <span className="flex justify-center py-6 text-texto-2"><Spinner /></span>
      ) : (
        <ul className="flex flex-col">
          {list.map((c) => {
            const on = picked.includes(c.conversation_id);
            return (
              <li key={c.conversation_id}>
                <label className="flex min-h-14 items-center gap-3 border-b border-uva-clara">
                  <ConvAvatar c={c} />
                  <span className="min-w-0 flex-1 truncate font-bold">
                    {c.title}
                    {c.conversation_id === currentId ? <span className="font-normal text-texto-3"> (esta conversa)</span> : null}
                  </span>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && picked.length >= 5}
                    onChange={() => setPicked((p) => (on ? p.filter((x) => x !== c.conversation_id) : [...p, c.conversation_id]))}
                    className="size-5 accent-roxo"
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <Button loading={busy} disabled={!picked.length} onClick={send}>
        Encaminhar{picked.length ? ` (${picked.length})` : ""}
      </Button>
    </Sheet>
  );
}

export function ConvAvatar({ c, size = 44 }: { c: Pick<ChatListItem, "kind" | "title" | "avatar_url" | "partner_role">; size?: 32 | 40 | 44 | 88 }) {
  if (c.kind === "FAMILY") {
    return (
      <span className="block shrink-0 overflow-hidden rounded-full border-2 border-sol bg-uva-clara" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="size-full object-cover" />
      </span>
    );
  }
  return <Avatar name={c.title} url={c.avatar_url} role={c.partner_role ?? undefined} size={size} />;
}

type InfoRow = { user_id: string; username: string; nickname: string; avatar_url: string | null; role: Role; delivered_at: string | null; read_at: string | null };

/** Dados da mensagem: quem leu e para quem foi entregue (só de mensagens minhas). */
function InfoSection({ title, items, field }: { title: string; items: InfoRow[]; field: "read_at" | "delivered_at" | null }) {
  return (
    items.length ? (
      <section className="flex flex-col gap-1">
        <h3 className="text-sm font-bold text-texto-2">{title} · {items.length}</h3>
        <ul className="flex flex-col">
          {items.slice(0, 100).map((r) => (
            <li key={r.user_id} className="flex items-center gap-3 border-b border-uva-clara py-2">
              <Avatar name={r.nickname} url={r.avatar_url} role={r.role} size={32} />
              <span className="min-w-0 flex-1 truncate">{r.nickname}</span>
              {field && r[field] ? <span className="text-xs text-texto-3">{dateTime(r[field]!)}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    ) : null
  );
}

export function InfoSheet({ m, showRead, onClose }: { m: ChatMessage | null; showRead: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<{ id: string; list: InfoRow[] } | null>(null);
  const open = m !== null;
  useEffect(() => {
    if (!m) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("message_info", { p_id: m.id })
      .then(({ data }) => alive && setRows({ id: m.id, list: (data ?? []) as InfoRow[] }));
    return () => {
      alive = false;
    };
  }, [m]);
  const list = rows && m && rows.id === m.id ? rows.list : null;
  const read = list?.filter((r) => r.read_at) ?? [];
  const delivered = list?.filter((r) => !r.read_at && r.delivered_at) ?? [];
  const waiting = list?.filter((r) => !r.read_at && !r.delivered_at) ?? [];
  return (
    <Sheet open={open} onClose={onClose} title="Dados da mensagem">
      {m ? <p className="text-sm text-texto-3">Enviada {dateTime(m.created_at)}{m.edited_at ? ` · editada ${dateTime(m.edited_at)}` : ""}</p> : null}
      {list === null ? (
        <span className="flex justify-center py-6 text-texto-2"><Spinner /></span>
      ) : (
        <>
          {showRead ? <InfoSection title="Lida por" items={read} field="read_at" /> : null}
          <InfoSection title="Entregue a" items={showRead ? delivered : [...read, ...delivered]} field="delivered_at" />
          <InfoSection title="Ainda não recebeu" items={waiting} field={null} />
          {!showRead ? (
            <p className="text-sm text-texto-3">Você desligou a confirmação de leitura em Configurações, então não vê quem leu.</p>
          ) : (
            <p className="text-sm text-texto-3">Quem desligou a confirmação de leitura aparece só como “entregue”.</p>
          )}
        </>
      )}
    </Sheet>
  );
}

export function ReportSheet({ m, onClose }: { m: ChatMessage | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const send = async () => {
    if (!m) return;
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("report_content", { p_type: "MESSAGE", p_target: m.id, p_reason: reason });
    setBusy(false);
    if (error) return toast(errorMessage(error), "erro");
    setReason("");
    onClose();
    toast("Denúncia enviada. A staff vê só esta mensagem, não a conversa.");
  };
  return (
    <Sheet open={m !== null} onClose={onClose} title="Denunciar mensagem">
      <p className="text-sm text-texto-2">O Líder, os Admins e o Moderador SC recebem uma cópia só desta mensagem. Quem mandou não fica sabendo quem denunciou.</p>
      <Field label="O que aconteceu?">
        <textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className={textareaClass} />
      </Field>
      <Button variant="destrutivo" loading={busy} disabled={reason.trim().length < 3} onClick={send}>
        Enviar denúncia
      </Button>
    </Sheet>
  );
}

const MUTE_OPTIONS = [
  { label: "8 horas", ms: 8 * 3600_000 },
  { label: "1 semana", ms: 7 * 24 * 3600_000 },
  { label: "Sempre", ms: null },
];

/** Menu ⋮ da conversa. */
export function ConversationMenu({
  open,
  header,
  onClose,
  onFlag,
  onInfo,
  onFavorites,
}: {
  open: boolean;
  header: ConversationHeader;
  onClose: () => void;
  onFlag: (flag: string, value: boolean, until?: string | null) => Promise<void>;
  onInfo: () => void;
  onFavorites: () => void;
}) {
  const [mute, setMute] = useState(false);
  const close = () => {
    setMute(false);
    onClose();
  };
  const item = (label: string, icon: string, fn: () => void, danger = false) => (
    <li key={label}>
      <button type="button" onClick={fn} className={`flex min-h-12 w-full items-center gap-3 border-b border-uva-clara px-1 text-left ${danger ? "text-coral" : ""}`}>
        <span aria-hidden className="w-6 text-center">{icon}</span>
        {label}
      </button>
    </li>
  );
  return (
    <Sheet open={open} onClose={close} title={mute ? "Silenciar por…" : "Conversa"}>
      {mute ? (
        <ul className="flex flex-col">
          {MUTE_OPTIONS.map((o) =>
            item(o.label, "🔕", () => {
              void onFlag("mute", true, o.ms ? new Date(Date.now() + o.ms).toISOString() : null);
              close();
            }),
          )}
        </ul>
      ) : (
        <ul className="flex flex-col">
          {item(header.kind === "DIRECT" ? "Dados do contato" : "Dados do grupo", "ℹ️", () => { close(); onInfo(); })}
          {item("Mensagens favoritas", "⭐", () => { close(); onFavorites(); })}
          {header.me.muted
            ? item("Ativar notificações", "🔔", () => { void onFlag("mute", false); close(); })
            : item("Silenciar notificações", "🔕", () => setMute(true))}
          {item(header.me.favorite ? "Tirar das favoritas" : "Adicionar às favoritas", "💜", () => { void onFlag("favorite", !header.me.favorite); close(); })}
          {item(header.me.pinned ? "Desafixar conversa" : "Fixar conversa", "📌", () => { void onFlag("pin", !header.me.pinned); close(); })}
          {header.kind !== "FAMILY"
            ? item(header.me.archived ? "Desarquivar" : "Arquivar", "🗄️", () => { void onFlag("archive", !header.me.archived); close(); })
            : null}
          {item("Marcar como não lida", "🔵", () => { void onFlag("unread", true); close(); })}
          {item("Limpar conversa (só para mim)", "🧹", () => { void onFlag("clear", true); close(); }, true)}
        </ul>
      )}
    </Sheet>
  );
}

type Member = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; conv_role: "MEMBER" | "ADMIN"; availability: ShownAvailability | null };

/** Informações da conversa (tocar no cabeçalho): perfil, descrição, integrantes, fixadas. */
export function ConversationInfo({
  open,
  header,
  onClose,
  onJump,
}: {
  open: boolean;
  header: ConversationHeader;
  onClose: () => void;
  onJump: (id: string) => void;
}) {
  const [members, setMembers] = useState<Member[] | null>(null);
  useEffect(() => {
    if (!open || header.kind === "DIRECT") return;
    let alive = true;
    void supabaseBrowser()
      .rpc("conversation_members_list", { p_conv: header.id })
      .then(({ data }) => alive && setMembers((data ?? []) as Member[]));
    return () => {
      alive = false;
    };
  }, [open, header.id, header.kind]);

  const p = header.partner;
  const title = p ? p.nickname : (header.title ?? "Grupo");
  return (
    <Sheet open={open} onClose={onClose} title={header.kind === "DIRECT" ? "Dados do contato" : "Dados do grupo"}>
      <div className="flex flex-col items-center gap-2 text-center">
        {p ? (
          <Avatar name={p.nickname} url={p.avatar_url} role={p.role} size={88} />
        ) : (
          <ConvAvatar c={{ kind: header.kind, title, avatar_url: header.avatar_url, partner_role: null }} size={88} />
        )}
        <h3 className="font-display text-2xl">{title}</h3>
        {p ? (
          <>
            <span className="flex items-center gap-2 text-sm text-texto-3">
              @{p.username} <RoleBadge role={p.role} />
            </span>
            {p.availability ? <span className="text-sm text-texto-2">{AVAILABILITY_LABEL[p.availability]}</span> : null}
            <Link href={`/social/perfil/${p.username}`} className="font-bold">
              Ver perfil completo
            </Link>
          </>
        ) : (
          <span className="text-sm text-texto-3">
            {header.members_count} integrantes · {header.online_count} online
          </span>
        )}
        {header.description ? <p className="whitespace-pre-line text-texto-2">{header.description}</p> : null}
        {header.only_admins ? <p className="text-sm text-sol">Só administradores podem escrever agora.</p> : null}
      </div>

      {header.pinned.length ? (
        <section className="flex flex-col gap-1">
          <h4 className="text-sm font-bold text-texto-2">Fixadas</h4>
          {header.pinned.map((x) => (
            <button key={x.id} type="button" onClick={() => { onClose(); onJump(x.id); }} className="truncate rounded-xl bg-uva-clara px-3 py-2 text-left text-sm">
              📌 <strong>{x.sender_nickname}:</strong> {x.preview}
            </button>
          ))}
        </section>
      ) : null}

      {header.kind !== "DIRECT" ? (
        <section className="flex flex-col gap-1">
          <h4 className="text-sm font-bold text-texto-2">Integrantes · {header.members_count}</h4>
          {members === null ? (
            <span className="flex justify-center py-4 text-texto-2"><Spinner /></span>
          ) : (
            <ul className="flex flex-col">
              {members.map((u) => (
                <li key={u.id}>
                  <Link href={`/social/perfil/${u.username}`} className="flex items-center gap-3 border-b border-uva-clara py-2 text-texto no-underline">
                    <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={40} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <strong className="truncate">{u.nickname}</strong>
                      <span className="text-xs text-texto-3">{u.availability ? AVAILABILITY_LABEL[u.availability] : `@${u.username}`}</span>
                    </span>
                    <RoleBadge role={u.role} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </Sheet>
  );
}

/** Mensagens favoritas desta conversa. */
export function FavoritesSheet({ open, conversationId, onClose, onJump }: { open: boolean; conversationId: string; onClose: () => void; onJump: (id: string) => void }) {
  const [list, setList] = useState<ChatMessage[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void supabaseBrowser()
      .rpc("favorite_messages", { p_conv: conversationId })
      .then(({ data }) => alive && setList((data ?? []) as ChatMessage[]));
    return () => {
      alive = false;
    };
  }, [open, conversationId]);
  return (
    <Sheet open={open} onClose={onClose} title="Mensagens favoritas">
      {list === null ? (
        <span className="flex justify-center py-6 text-texto-2"><Spinner /></span>
      ) : list.length === 0 ? (
        <p className="py-4 text-texto-2">Segure uma mensagem e toque em “Favoritar” para guardar aqui.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => { onClose(); onJump(m.id); }} className="flex w-full flex-col gap-0.5 rounded-xl bg-uva-clara px-3 py-2 text-left">
                <span className="flex justify-between text-xs text-texto-3">
                  <strong className="text-texto-2">{m.sender.nickname}</strong>
                  {dateTime(m.created_at)}
                </span>
                <span className="line-clamp-3 text-sm">{m.content ?? previewKind(m.kind)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
