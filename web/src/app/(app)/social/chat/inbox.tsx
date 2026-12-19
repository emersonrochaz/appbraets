"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Spinner } from "@/components/ui";
import { isSystemConv, listTime, type ChatListItem } from "@/lib/chat";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { AVAILABILITY_COLOR, type Role, type ShownAvailability } from "@/lib/types";
import { ReceiptIcon } from "./c/[id]/bubble";
import { ConvAvatar } from "./c/[id]/sheets";

type Filter = "all" | "unread" | "groups" | "favorites" | "archived";
type Hit = { message_id: string; conversation_id: string; title: string; sender_nickname: string; content: string; created_at: string };
type Member = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; availability: ShownAvailability | null };

const MUTE = [
  { label: "8 horas", ms: 8 * 3600_000 },
  { label: "1 semana", ms: 7 * 24 * 3600_000 },
  { label: "Sempre", ms: null },
];

export function Inbox({ initial, meId }: { initial: ChatListItem[]; meId: string }) {
  const [list, setList] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [actions, setActions] = useState<ChatListItem | null>(null);
  const [mutePick, setMutePick] = useState(false);
  const [newChat, setNewChat] = useState(false);
  const toast = useToast();

  const reload = useCallback(async () => {
    const { data } = await supabaseBrowser().rpc("chat_list");
    if (data) setList(data as ChatListItem[]);
  }, []);

  // Mensagem nova em qualquer conversa minha (o banco só manda as que posso ler): atualiza a lista.
  useEffect(() => {
    const supabase = supabaseBrowser();
    let t: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => void reload(), 400);
    };
    const ch = supabase
      .channel(`inbox-${meId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_reads" }, schedule)
      .subscribe((s) => s === "SUBSCRIBED" && schedule());
    const onVis = () => document.visibilityState === "visible" && schedule();
    document.addEventListener("visibilitychange", onVis);
    // Quem está online muda sem mensagem nova: confere a cada minuto com a tela aberta.
    const every = setInterval(() => document.visibilityState === "visible" && schedule(), 60_000);
    return () => {
      clearInterval(every);
      if (t) clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
      void supabase.removeChannel(ch);
    };
  }, [meId, reload]);

  // Busca no conteúdo das conversas (só as que eu posso ler).
  const searchSeq = useRef(0);
  useEffect(() => {
    const term = q.trim();
    const seq = ++searchSeq.current;
    if (term.length < 2) return;
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("chat_search", { p_query: term });
      if (seq === searchSeq.current) setHits((data ?? []) as Hit[]);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const term = q.trim().toLowerCase();
  const archivedCount = list.filter((c) => c.archived).length;
  const shown = useMemo(() => {
    let l = list.filter((c) => (filter === "archived" ? c.archived : !c.archived));
    if (filter === "unread") l = l.filter((c) => c.unread > 0 || c.marked_unread);
    if (filter === "groups") l = l.filter((c) => c.kind !== "DIRECT");
    if (filter === "favorites") l = l.filter((c) => c.favorite);
    if (term) l = l.filter((c) => c.title.toLowerCase().includes(term) || (c.partner_username ?? "").toLowerCase().includes(term));
    return l;
  }, [list, filter, term]);

  const flag = async (c: ChatListItem, f: string, value: boolean, until?: string | null) => {
    setActions(null);
    setMutePick(false);
    const { error } = await supabaseBrowser().rpc(f === "read" ? "mark_conversation_read" : "set_conversation_flag",
      f === "read" ? { p_conv: c.conversation_id } : { p_conv: c.conversation_id, p_flag: f, p_value: value, p_until: until ?? null });
    if (error) return toast(errorMessage(error), "erro");
    void reload();
  };

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "Todas" },
    { id: "unread", label: "Não lidas" },
    { id: "groups", label: "Grupos" },
    { id: "favorites", label: "Favoritas" },
    ...(archivedCount || filter === "archived" ? [{ id: "archived" as Filter, label: `Arquivadas · ${archivedCount}` }] : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (e.target.value.trim().length < 2) setHits([]);
        }}
        placeholder="Buscar conversa ou mensagem"
        aria-label="Buscar conversa ou mensagem"
        className="h-11 rounded-full border border-borda bg-uva px-4 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
      />
      <nav aria-label="Filtros" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold ${filter === f.id ? "bg-lilas text-tinta" : "bg-uva text-texto-2"}`}
          >
            {f.label}
          </button>
        ))}
      </nav>

      {shown.length ? (
        <ul className="flex flex-col">
          {shown.map((c) => (
            <Row key={c.conversation_id} c={c} onActions={() => setActions(c)} />
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-texto-2">
          {term ? "Nenhuma conversa com esse nome." : filter === "unread" ? "Tudo lido por aqui." : filter === "favorites" ? "Nenhuma conversa favorita. Use o menu ⋯ de uma conversa." : "Nenhuma conversa aqui."}
        </p>
      )}

      {term.length >= 2 && hits.length ? (
        <section className="flex flex-col gap-1">
          <h2 className="text-sm font-bold text-texto-2">Mensagens</h2>
          <ul className="flex flex-col">
            {hits.map((h) => (
              <li key={h.message_id}>
                <Link href={`/social/chat/c/${h.conversation_id}?msg=${h.message_id}`} className="flex flex-col border-b border-uva-clara py-2 text-texto no-underline">
                  <span className="flex justify-between text-xs text-texto-3">
                    <strong className="text-texto-2">{h.title}</strong>
                    {listTime(h.created_at)}
                  </span>
                  <span className="line-clamp-2 text-sm">
                    <span className="text-texto-3">{h.sender_nickname}: </span>
                    {h.content}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setNewChat(true)}
        aria-label="Nova conversa"
        className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-[max(1rem,calc(50vw-224px))] z-30 flex size-14 items-center justify-center rounded-2xl bg-roxo text-2xl text-white shadow-lg sm:bottom-[calc(env(safe-area-inset-bottom)+6.5rem)]"
      >
        <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M4 5h16v11H9l-5 4z" />
          <path d="M12 8v5M9.5 10.5h5" />
        </svg>
      </button>

      <Sheet open={actions !== null} onClose={() => { setActions(null); setMutePick(false); }} title={mutePick ? "Silenciar por…" : (actions?.title ?? "Conversa")}>
        {actions ? (
          mutePick ? (
            <ul className="flex flex-col">
              {MUTE.map((o) => (
                <li key={o.label}>
                  <SheetItem icon="🔕" label={o.label} onClick={() => void flag(actions, "mute", true, o.ms ? new Date(Date.now() + o.ms).toISOString() : null)} />
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col">
              <li><SheetItem icon="📌" label={actions.pinned_at ? "Desafixar" : "Fixar no topo"} onClick={() => void flag(actions, "pin", !actions.pinned_at)} /></li>
              <li>
                {actions.muted ? (
                  <SheetItem icon="🔔" label="Ativar notificações" onClick={() => void flag(actions, "mute", false)} />
                ) : (
                  <SheetItem icon="🔕" label="Silenciar" onClick={() => setMutePick(true)} />
                )}
              </li>
              <li><SheetItem icon="💜" label={actions.favorite ? "Tirar das favoritas" : "Adicionar às favoritas"} onClick={() => void flag(actions, "favorite", !actions.favorite)} /></li>
              <li>
                {actions.unread > 0 || actions.marked_unread ? (
                  <SheetItem icon="✅" label="Marcar como lida" onClick={() => void flag(actions, "read", true)} />
                ) : (
                  <SheetItem icon="🔵" label="Marcar como não lida" onClick={() => void flag(actions, "unread", true)} />
                )}
              </li>
              {!isSystemConv(actions.kind) ? (
                <li><SheetItem icon="🗄️" label={actions.archived ? "Desarquivar" : "Arquivar"} onClick={() => void flag(actions, "archive", !actions.archived)} /></li>
              ) : null}
            </ul>
          )
        ) : null}
      </Sheet>

      <NewChatSheet open={newChat} meId={meId} onClose={() => setNewChat(false)} />
    </div>
  );
}

function SheetItem({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center gap-3 border-b border-uva-clara px-1 text-left">
      <span aria-hidden className="w-6 text-center">{icon}</span>
      {label}
    </button>
  );
}

function Row({ c, onActions }: { c: ChatListItem; onActions: () => void }) {
  const unread = c.unread > 0 || c.marked_unread;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const start = () => {
    longPressed.current = false;
    timer.current = setTimeout(() => {
      longPressed.current = true;
      navigator.vibrate?.(10);
      onActions();
    }, 500);
  };
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  return (
    <li className="flex items-center border-b border-uva-clara">
      <Link
        href={`/social/chat/c/${c.conversation_id}`}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => {
          e.preventDefault();
          onActions();
        }}
        onClick={(e) => {
          if (longPressed.current) e.preventDefault();
        }}
        style={{ WebkitTouchCallout: "none" }}
        className="flex min-w-0 flex-1 select-none items-center gap-3 py-2.5 text-texto no-underline"
      >
        <span className="relative">
          <ConvAvatar c={c} size={44} />
          {c.partner_availability && c.partner_availability !== "OFFLINE" ? (
            <span aria-hidden className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-noite" style={{ background: AVAILABILITY_COLOR[c.partner_availability] }} />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-2">
            <strong className="truncate text-texto">{c.title}</strong>
            {c.last_at ? <span className={`shrink-0 text-xs ${unread && !c.muted ? "font-bold text-mar" : "text-texto-3"}`}>{listTime(c.last_at)}</span> : null}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="flex min-w-0 flex-1 items-center gap-1 truncate text-sm text-texto-2">
              {c.last_from_me && c.last_status ? <ReceiptIcon state={c.last_status} className="shrink-0" /> : null}
              <span className="truncate">
                {c.last_preview
                  ? `${c.last_from_me ? "Você: " : c.kind !== "DIRECT" && c.last_sender_nickname ? `${c.last_sender_nickname}: ` : ""}${c.last_preview}`
                  : c.kind === "FAMILY" ? "O grupo da Família Bræts" : c.kind === "GENERAL" ? "Todo mundo do app" : "Sem mensagens"}
              </span>
            </span>
            {c.muted ? <span aria-label="silenciada" className="text-xs">🔕</span> : null}
            {c.pinned_at ? <span aria-label="fixada" className="text-xs">📌</span> : null}
            {unread ? (
              <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${c.muted ? "bg-texto-3 text-noite" : "bg-mar text-mar-tinta"}`}>
                {c.unread > 0 ? (c.unread >= 100 ? "99+" : c.unread) : ""}
              </span>
            ) : null}
          </span>
        </span>
      </Link>
      <button type="button" onClick={onActions} aria-label={`Opções de ${c.title}`} className="flex size-11 shrink-0 items-center justify-center text-texto-3">
        ⋯
      </button>
    </li>
  );
}

/** Iniciar conversa: busca integrantes e abre a conversa privada. */
function NewChatSheet({ open, meId, onClose }: { open: boolean; meId: string; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Member[] | null>(null);
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("search_members", { p_search: q || null, p_limit: 40 });
      if (alive) setList(((data ?? []) as Member[]).filter((m) => m.id !== meId));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, q, meId]);
  return (
    <Sheet open={open} onClose={onClose} title="Nova conversa">
      <Link
        href="/social/chat/novo-grupo"
        onClick={onClose}
        className="flex min-h-14 items-center gap-3 rounded-2xl bg-uva-clara px-3 font-bold text-texto no-underline"
      >
        <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-roxo text-xl text-white">👥</span>
        Novo grupo
      </Link>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar integrante"
        aria-label="Buscar integrante"
        className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
      />
      {list === null ? (
        <span className="flex justify-center py-6 text-texto-2"><Spinner /></span>
      ) : list.length === 0 ? (
        <p className="py-4 text-texto-2">Ninguém com esse nome.</p>
      ) : (
        <ul className="flex flex-col">
          {list.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/social/chat/${u.username}`);
                }}
                className="flex w-full items-center gap-3 border-b border-uva-clara py-2 text-left"
              >
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={40} />
                <span className="flex min-w-0 flex-col">
                  <strong className="truncate">{u.nickname}</strong>
                  <span className="text-xs text-texto-3">@{u.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
