"use client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { requestProfileCheck } from "@/lib/unread";
import { removeChatFiles, verifyUpload } from "../../actions";
import { downloadFile, stopAllPlayback, uploadWithProgress } from "@/lib/chat-media";
import { DEFAULT_LIMITS, type ChatLimits, type Sticker } from "@/lib/stickers";
import { AttachPreview, voiceJob, type Job, type Source } from "./attach";
import type { RecentGif } from "./expressions";
import { MediaViewer, metaOf } from "./media";
import {
  dayKey,
  dayLabel,
  hourMinute,
  mergeMessages,
  receiptOf,
  sameRun,
  type ChatMessage,
  type ChatUser,
  type ConversationHeader,
  type GroupMember,
  type LinkPreview,
  type PollMeta,
} from "@/lib/chat";
import { AVAILABILITY_LABEL } from "@/lib/types";
import { Bubble } from "./bubble";
import { Composer, type ComposerMode } from "./composer";
import { PollSheet } from "./polls";
import { ConvAvatar, ConversationInfo, ConversationMenu, DeleteSheet, FavoritesSheet, ForwardSheet, InfoSheet, MessageMenu, ReportSheet, SaveStickerSheet } from "./sheets";

const PAGE = 50;
const TYPING_TTL = 5000;

type Typing = { name: string; until: number };

const noopSubscribe = () => () => {};

function without<T>(o: Record<string, T>, key: string): Record<string, T> {
  if (!(key in o)) return o;
  const next = { ...o };
  delete next[key];
  return next;
}

/** Altura e posição da área visível (o teclado do iPhone encolhe a tela sem avisar o layout). */
function useVisualViewport() {
  const [vv, setVv] = useState<{ h: number | null; top: number; keyboard: boolean }>({ h: null, top: 0, keyboard: false });
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const update = () => setVv({ h: v.height, top: v.offsetTop, keyboard: window.innerHeight - v.height > 120 });
    update();
    v.addEventListener("resize", update);
    v.addEventListener("scroll", update);
    return () => {
      v.removeEventListener("resize", update);
      v.removeEventListener("scroll", update);
    };
  }, []);
  return vv;
}

export function Conversation({ header: initialHeader, initial, hasMore: initialHasMore, me, focus, limits = DEFAULT_LIMITS }: {
  header: ConversationHeader;
  initial: ChatMessage[];
  hasMore: boolean;
  me: ChatUser;
  /** Mensagem a mostrar ao abrir (resultado da busca da central). */
  focus?: string | null;
  limits?: ChatLimits;
}) {
  const id = initialHeader.id;
  const router = useRouter();
  const toast = useToast();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const vv = useVisualViewport();

  const [header, setHeader] = useState(initialHeader);
  const [messages, setMessages] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [detached, setDetached] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const [mode, setMode] = useState<ComposerMode>(null);
  const [typing, setTyping] = useState<Record<string, Typing>>({});
  const [highlight, setHighlight] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [sheet, setSheet] = useState<{ kind: "delete" | "forward" | "info" | "report"; m: ChatMessage } | null>(null);
  const [panel, setPanel] = useState<"menu" | "info" | "favorites" | null>(null);
  const [search, setSearch] = useState<{ q: string; results: { message_id: string; sender_nickname: string; content: string; created_at: string }[] } | null>(null);

  const [progress, setProgress] = useState<Record<string, number>>({});
  const [attachFiles, setAttachFiles] = useState<{ files: File[]; source: Source } | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const jobs = useRef(new Map<string, Job>());
  const [saveSticker, setSaveSticker] = useState<string | null>(null);

  // Sair da conversa (ou o app ir para o fundo): nenhum áudio continua tocando (RF-15).
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && stopAllPlayback();
    document.addEventListener("visibilitychange", onHide);
    const pending = jobs.current;
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      stopAllPlayback();
      pending.forEach((j) => j.abort?.abort());
    };
  }, []);

  const scroller = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const prepend = useRef<{ height: number; top: number } | null>(null);
  const pendingJump = useRef<string | null>(null);
  const typingChannel = useRef<RealtimeChannel | null>(null);
  const lastTypingSent = useRef(0);
  // Primeira não lida ao abrir (RF-03): fixa durante a visita, a marca "Não lidas" não pula.
  const [firstUnreadId] = useState<string | null>(
    () => initial.find((m) => m.created_at > initialHeader.me.last_read_at && m.sender.id !== me.id && !m.deleted)?.id ?? null,
  );
  const messagesRef = useRef(messages);
  const detachedRef = useRef(detached);
  useEffect(() => {
    messagesRef.current = messages;
    detachedRef.current = detached;
  });

  const showRead = header.me.read_receipts;
  const group = header.kind !== "DIRECT";

  // ---------------------------------------------------------------- leitura

  const markTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markRead = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    if (markTimer.current) clearTimeout(markTimer.current);
    markTimer.current = setTimeout(() => void supabaseBrowser().rpc("mark_conversation_read", { p_conv: id }).then(requestProfileCheck), 600);
  }, [id]);

  useEffect(() => {
    markRead();
    const onVis = () => document.visibilityState === "visible" && markRead();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [markRead]);

  // ---------------------------------------------------------------- sincronização

  const cursor = () => {
    let c = "";
    for (const m of messagesRef.current) {
      if (m.local) continue;
      const t = m.updated_at && m.updated_at > m.created_at ? m.updated_at : m.created_at;
      if (t > c) c = t;
    }
    return c || new Date(Date.now() - 60_000).toISOString();
  };

  // Integrantes (menções no compositor e "Dados do grupo").
  const [members, setMembers] = useState<GroupMember[] | null>(null);
  const loadMembers = useCallback(async () => {
    if (initialHeader.kind === "DIRECT") return;
    const { data } = await supabaseBrowser().rpc("conversation_members_list", { p_conv: id });
    if (data) setMembers(data as GroupMember[]);
  }, [id, initialHeader.kind]);
  useEffect(() => {
    if (initialHeader.kind === "DIRECT") return;
    let alive = true;
    void supabaseBrowser()
      .rpc("conversation_members_list", { p_conv: id })
      .then(({ data }) => alive && data && setMembers(data as GroupMember[]));
    return () => {
      alive = false;
    };
  }, [id, initialHeader.kind]);

  const refreshHeader = useCallback(async () => {
    const { data, error } = await supabaseBrowser().rpc("conversation_header", { p_conv: id });
    if (data) setHeader(data as ConversationHeader);
    else if (!error) {
      // Saiu ou foi removido do grupo: volta para a central.
      toast("Você não participa mais desta conversa.", "erro");
      router.replace("/social/chat");
    }
  }, [id, router, toast]);

  const syncing = useRef(false);
  const again = useRef(false);
  const sync = useCallback(async () => {
    if (syncing.current) {
      again.current = true;
      return;
    }
    syncing.current = true;
    try {
      const after = new Date(Date.parse(cursor()) - 3000).toISOString();
      const { data, error } = await supabaseBrowser().rpc("chat_since", { p_conv: id, p_after: after });
      if (error || !Array.isArray(data)) return;
      const incoming = data as ChatMessage[];
      if (!incoming.length) return;
      const known = new Set(messagesRef.current.map((m) => m.id));
      const knownClients = new Set(messagesRef.current.map((m) => m.client_id).filter(Boolean));
      const fresh = incoming.filter((m) => !known.has(m.id) && !(m.client_id && knownClients.has(m.client_id)));
      // Lendo mensagens antigas (fora do fim): só atualiza as que estão na tela e conta as novas.
      const apply = detachedRef.current ? incoming.filter((m) => known.has(m.id)) : incoming;
      setMessages((cur) => mergeMessages(cur, apply));
      // Avisos do grupo (entrou, saiu, novo nome, admin...): atualiza cabeçalho e integrantes.
      if (fresh.some((m) => m.kind === "SYSTEM")) {
        void refreshHeader();
        void loadMembers();
      }
      const fromOthers = fresh.filter((m) => m.sender.id !== me.id);
      if (fromOthers.length) {
        if (atBottomRef.current && !detachedRef.current) markRead();
        else setNewCount((n) => n + fromOthers.length);
      }
    } finally {
      syncing.current = false;
      if (again.current) {
        again.current = false;
        void sync();
      }
    }
  }, [id, me.id, markRead, refreshHeader, loadMembers]);

  useEffect(() => {
    const supabase = supabaseBrowser();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void sync(), 120);
    };
    const db = supabase
      .channel(`conversa-${id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${id}` }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_reads", filter: `conversation_id=eq.${id}` }, (p) => {
        const row = p.new as { user_id: string; delivered_at: string; read_at: string | null };
        if (!row?.user_id || row.user_id === me.id) return;
        setHeader((h) => ({
          ...h,
          reads: h.reads.some((r) => r.user_id === row.user_id)
            ? h.reads.map((r) => (r.user_id === row.user_id ? { user_id: row.user_id, delivered_at: row.delivered_at, read_at: row.read_at } : r))
            : [...h.reads, { user_id: row.user_id, delivered_at: row.delivered_at, read_at: row.read_at }],
        }));
      })
      // Reconectou: busca o que chegou enquanto estava fora.
      .subscribe((status) => status === "SUBSCRIBED" && schedule());

    // "Digitando…": canal privado do Realtime (só membros da conversa entram).
    let typingCh: RealtimeChannel | null = null;
    void (async () => {
      try {
        await supabase.realtime.setAuth();
      } catch {
        // sem sessão: o canal privado recusa e só não mostra "digitando"
      }
      typingCh = supabase
        .channel(`chat:${id}`, { config: { private: true, broadcast: { self: false } } })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          const p = payload as { user: string; name: string; stop?: boolean };
          if (!p?.user || p.user === me.id) return;
          setTyping((t) => {
            const next = { ...t };
            if (p.stop) delete next[p.user];
            else next[p.user] = { name: p.name, until: Date.now() + TYPING_TTL };
            return next;
          });
        })
        .subscribe();
      typingChannel.current = typingCh;
    })();

    const onVis = () => {
      if (document.visibilityState === "visible") {
        schedule();
        void refreshHeader();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onVis);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onVis);
      void supabase.removeChannel(db);
      if (typingCh) void supabase.removeChannel(typingCh);
      typingChannel.current = null;
    };
  }, [id, me.id, sync, refreshHeader]);

  // Indicadores de "digitando" expiram sozinhos.
  const typingActive = Object.keys(typing).length > 0;
  useEffect(() => {
    if (!typingActive) return;
    const t = setInterval(() => {
      setTyping((cur) => {
        const now = Date.now();
        const next = Object.fromEntries(Object.entries(cur).filter(([, v]) => v.until > now));
        return Object.keys(next).length === Object.keys(cur).length ? cur : next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [typingActive]);

  // Presença dos integrantes (online) muda devagar: atualiza a cada minuto.
  useEffect(() => {
    const t = setInterval(() => void refreshHeader(), 60_000);
    return () => clearInterval(t);
  }, [refreshHeader]);

  const sendTyping = useCallback(
    (stop = false) => {
      const ch = typingChannel.current;
      if (!ch) return;
      const now = Date.now();
      if (!stop && now - lastTypingSent.current < 2500) return;
      lastTypingSent.current = stop ? 0 : now;
      void ch.send({ type: "broadcast", event: "typing", payload: { user: me.id, name: me.nickname, stop } });
    },
    [me.id, me.nickname],
  );

  // ---------------------------------------------------------------- rolagem

  const scrollToBottom = (smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };

  // Abre na primeira não lida (com o aviso) ou no fim.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const first = firstUnreadId ? document.getElementById(`unread-mark`) : null;
    if (first) el.scrollTop = Math.max(0, first.offsetTop - 80);
    else el.scrollTop = el.scrollHeight;
  }, [firstUnreadId]);

  const firstId = messages[0]?.id;
  const lastId = messages[messages.length - 1]?.id;
  const lastMine = messages[messages.length - 1]?.sender.id === me.id;

  // Histórico carregado em cima: mantém a mensagem que estava na tela no mesmo lugar.
  useLayoutEffect(() => {
    const el = scroller.current;
    const p = prepend.current;
    if (!el || !p) return;
    el.scrollTop = p.top + (el.scrollHeight - p.height);
    prepend.current = null;
  }, [firstId]);

  // Mensagem nova no fim: desce só se a pessoa já estava no fim (ou se foi ela que mandou).
  useLayoutEffect(() => {
    if (pendingJump.current) return;
    if (atBottomRef.current || lastMine) scrollToBottom(!atBottomRef.current);
  }, [lastId, lastMine]);

  // Teclado abriu/fechou ou a área mudou de tamanho: continua no fim se estava no fim.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (atBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ir até uma mensagem que acabou de ser carregada (busca, citação, fixada).
  useLayoutEffect(() => {
    const target = pendingJump.current;
    if (!target) return;
    const node = document.getElementById(`msg-${target}`);
    if (node) {
      node.scrollIntoView({ block: "center" });
      pendingJump.current = null;
    }
  }, [messages]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore) return;
    const oldest = messagesRef.current.find((m) => !m.local);
    if (!oldest) return;
    setLoadingOlder(true);
    const { data } = await supabaseBrowser().rpc("chat_history", { p_conv: id, p_before: oldest.created_at, p_limit: PAGE });
    const older = (data ?? []) as ChatMessage[];
    const el = scroller.current;
    if (el) prepend.current = { height: el.scrollHeight, top: el.scrollTop };
    setMessages((cur) => mergeMessages(older, cur));
    setHasMore(older.length >= PAGE);
    setLoadingOlder(false);
  }, [id, hasMore, loadingOlder]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (bottom !== atBottomRef.current) {
      atBottomRef.current = bottom;
      setAtBottom(bottom);
    }
    if (bottom && !detached && newCount) {
      setNewCount(0);
      markRead();
    }
    if (el.scrollTop < 400) void loadOlder();
  };

  const flash = (msgId: string) => {
    setHighlight(msgId);
    setTimeout(() => setHighlight((h) => (h === msgId ? null : h)), 1600);
  };

  const jumpTo = useCallback(
    async (msgId: string) => {
      const node = document.getElementById(`msg-${msgId}`);
      if (node) {
        node.scrollIntoView({ block: "center", behavior: "smooth" });
        flash(msgId);
        return;
      }
      const { data, error } = await supabaseBrowser().rpc("chat_history", { p_conv: id, p_around: msgId, p_limit: 60 });
      if (error) return toast(errorMessage(error), "erro");
      pendingJump.current = msgId;
      atBottomRef.current = false;
      setAtBottom(false);
      setDetached(true);
      setHasMore(true);
      setMessages(data as ChatMessage[]);
      flash(msgId);
    },
    [id, toast],
  );

  // Veio da busca da central (?msg=): vai até a mensagem e limpa o endereço.
  const focused = useRef(false);
  useEffect(() => {
    if (!focus || focused.current) return;
    focused.current = true;
    window.history.replaceState(null, "", `/social/chat/c/${id}`);
    const t = setTimeout(() => void jumpTo(focus), 50);
    return () => clearTimeout(t);
  }, [focus, id, jumpTo]);

  const backToEnd = async () => {
    setNewCount(0);
    if (detached) {
      const { data } = await supabaseBrowser().rpc("chat_history", { p_conv: id, p_limit: PAGE });
      atBottomRef.current = true;
      setAtBottom(true);
      setDetached(false);
      setHasMore(((data ?? []) as ChatMessage[]).length >= PAGE);
      setMessages(data as ChatMessage[]);
      requestAnimationFrame(() => scrollToBottom());
    } else {
      scrollToBottom(true);
    }
    markRead();
  };

  // ---------------------------------------------------------------- ações

  const fail = useCallback(
    (local: ChatMessage, msg: string) => {
      setMessages((cur) => cur.map((m) => (m.client_id === local.client_id && m.local ? { ...m, local: "failed" } : m)));
      setProgress((p) => without(p, local.id));
      toast(msg, "erro");
    },
    [toast],
  );

  /** Sobe os arquivos que faltam (com progresso), confere no servidor e grava a mensagem. */
  const deliverMedia = useCallback(
    async (local: ChatMessage, job: Job) => {
      const supabase = supabaseBrowser();
      if (!job.existing) {
        const totalBytes = job.uploads.reduce((n, u) => n + u.blob.size, 0) || 1;
        let done = job.uploads.filter((u) => u.path).reduce((n, u) => n + u.blob.size, 0);
        job.abort = new AbortController();
        for (const u of job.uploads) {
          if (u.path) continue;
          const path = `${me.id}/${id}/${crypto.randomUUID()}.${u.ext}`;
          const base = done;
          await uploadWithProgress("chat", path, u.blob, u.mime, (p) => setProgress((x) => ({ ...x, [local.id]: Math.min(0.98, (base + p * u.blob.size) / totalBytes) })), job.abort.signal);
          const check = await verifyUpload("chat", path, u.expect);
          if (check.error) throw new Error(check.error);
          u.path = path;
          done += u.blob.size;
        }
      }
      const files = job.existing ?? job.uploads.map((u) => u.path!);
      const { data, error } = await supabase.rpc("send_media", {
        p_conv: id,
        p_client_id: local.client_id,
        p_kind: job.kind,
        p_caption: local.content,
        p_reply_to: local.reply?.id ?? null,
        p_meta: { ...job.meta, files },
      });
      if (error) throw new Error(errorMessage(error));
      jobs.current.delete(local.client_id!);
      setProgress((p) => without(p, local.id));
      setMessages((cur) => mergeMessages(cur, [data as ChatMessage]));
      setTimeout(() => job.localUrls.forEach((u) => URL.revokeObjectURL(u)), 30_000);
    },
    [id, me.id],
  );

  const deliver = useCallback(
    async (local: ChatMessage) => {
      const supabase = supabaseBrowser();
      if (local.kind === "TEXT" || local.kind === "STICKER" || local.kind === "POLL") {
        const poll = local.metadata as PollMeta | null;
        const { data, error } =
          local.kind === "TEXT"
            ? await supabase.rpc("send_text", {
                p_conv: id,
                p_client_id: local.client_id,
                p_content: local.content,
                p_reply_to: local.reply?.id ?? null,
                p_link: (local.metadata as { link?: LinkPreview } | null)?.link ?? null,
              })
            : local.kind === "POLL"
              ? await supabase.rpc("send_poll", {
                  p_conv: id,
                  p_client_id: local.client_id,
                  p_question: poll?.question,
                  p_options: poll?.options,
                  p_multiple: poll?.multiple ?? false,
                  p_reply_to: local.reply?.id ?? null,
                })
              : await supabase.rpc("send_sticker", {
                p_conv: id,
                p_client_id: local.client_id,
                p_sticker: (local.metadata as { sticker_id?: string }).sticker_id,
                p_reply_to: local.reply?.id ?? null,
              });
        if (error) return fail(local, errorMessage(error));
        setMessages((cur) => mergeMessages(cur, [data as ChatMessage]));
        return;
      }
      const job = jobs.current.get(local.client_id!);
      if (!job) return fail(local, "O arquivo não está mais neste aparelho. Escolha de novo.");
      try {
        await deliverMedia(local, job);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        fail(local, (e as Error).message || "Não deu para enviar.");
      }
    },
    [id, fail, deliverMedia],
  );

  const openMedia = useCallback((m: ChatMessage) => setViewer(m.id), []);

  const cancelUpload = useCallback((m: ChatMessage) => {
    const job = m.client_id ? jobs.current.get(m.client_id) : undefined;
    job?.abort?.abort();
    if (job) {
      jobs.current.delete(m.client_id!);
      const uploaded = job.uploads.filter((u) => u.path).map((u) => `chat:${u.path}`);
      if (uploaded.length) void removeChatFiles(uploaded);
      setTimeout(() => job.localUrls.forEach((u) => URL.revokeObjectURL(u)), 1000);
    }
    setProgress((p) => without(p, m.id));
    setMessages((cur) => cur.filter((x) => x.id !== m.id));
  }, []);

  const enqueue = (kind: ChatMessage["kind"], content: string | null, metadata: Record<string, unknown> | null, job?: Job) => {
    if (detached) void backToEnd();
    const clientId = crypto.randomUUID();
    const reply = mode?.kind === "reply" ? mode.m : null;
    const local: ChatMessage = {
      id: `local-${clientId}`,
      conversation_id: id,
      client_id: clientId,
      kind,
      content,
      metadata,
      created_at: new Date().toISOString(),
      edited_at: null,
      updated_at: null,
      deleted: false,
      pinned: false,
      forwarded: false,
      sender: me,
      reply: reply
        ? { id: reply.id, kind: reply.kind, deleted: reply.deleted, content: reply.content, metadata: reply.metadata, sender_nickname: reply.sender.nickname, sender_id: reply.sender.id }
        : null,
      reactions: [],
      favorite: false,
      local: "pending",
    };
    if (job) {
      jobs.current.set(clientId, job);
      setProgress((p) => ({ ...p, [local.id]: 0 }));
    }
    setMode(null);
    sendTyping(true);
    atBottomRef.current = true;
    setMessages((cur) => mergeMessages(cur, [local]));
    void deliver(local);
  };

  const send = (text: string, link: LinkPreview | null) => enqueue("TEXT", text, link ? { link } : null);

  const [pollOpen, setPollOpen] = useState(false);
  const sendPoll = (p: PollMeta) => enqueue("POLL", null, { question: p.question, options: p.options, multiple: p.multiple });

  const votePoll = useCallback(
    async (m: ChatMessage, options: number[]) => {
      // Mostra o voto na hora; o servidor devolve a contagem certa.
      setMessages((cur) =>
        cur.map((x) => {
          if (x.id !== m.id || !x.poll) return x;
          const counts = x.poll.counts.map((c, i) => c - (x.poll!.mine.includes(i) ? 1 : 0) + (options.includes(i) ? 1 : 0));
          return { ...x, poll: { ...x.poll, counts, mine: options } };
        }),
      );
      const { data, error } = await supabaseBrowser().rpc("vote_poll", { p_id: m.id, p_options: options });
      if (error) {
        toast(errorMessage(error), "erro");
        void sync();
        return;
      }
      setMessages((cur) => mergeMessages(cur, [data as ChatMessage]));
    },
    [toast, sync],
  );

  const closePoll = useCallback(
    async (m: ChatMessage) => {
      const { data, error } = await supabaseBrowser().rpc("close_poll", { p_id: m.id });
      if (error) return toast(errorMessage(error), "erro");
      setMessages((cur) => mergeMessages(cur, [data as ChatMessage]));
      toast("Enquete encerrada");
    },
    [toast],
  );

  const sendJob = (job: Job, caption: string | null) =>
    enqueue(job.kind, caption, { ...job.meta, files: [], local_urls: job.localUrls }, job);

  const sendJobs = (list: Job[], caption: string) => {
    setAttachFiles(null);
    // A legenda vai na primeira foto/vídeo/documento (como no WhatsApp).
    list.forEach((j, i) => sendJob(j, i === 0 && j.kind !== "VOICE" && caption ? caption : null));
  };

  const sendSticker = (st: Sticker) =>
    enqueue("STICKER", null, {
      sticker_id: st.id, image: st.image, image_mime: st.image_mime, animated: st.animated, audio: st.audio ?? null,
      audio_mime: st.audio_mime ?? null, has_audio: st.has_audio, width: st.width, height: st.height,
    });

  const sendGif = (g: RecentGif) =>
    sendJob(
      { kind: "GIF", uploads: [], existing: [g.path], meta: { width: g.width ?? undefined, height: g.height ?? undefined, mime: g.mime }, localUrls: [] },
      null,
    );

  const retry = (m: ChatMessage) => {
    setMessages((cur) => cur.map((x) => (x.id === m.id ? { ...x, local: "pending" } : x)));
    if (m.client_id && jobs.current.has(m.client_id)) setProgress((p) => ({ ...p, [m.id]: 0 }));
    void deliver({ ...m, local: "pending" });
  };

  const viewList = useMemo(
    () => messages.filter((x) => !x.local && !x.deleted && ["IMAGE", "VIDEO", "GIF"].includes(x.kind) && !metaOf(x).expired),
    [messages],
  );
  const viewIndex = viewer ? viewList.findIndex((x) => x.id === viewer) : -1;

  const edit = async (m: ChatMessage, text: string) => {
    const { data, error } = await supabaseBrowser().rpc("edit_message", { p_id: m.id, p_content: text });
    if (error) {
      toast(errorMessage(error), "erro");
      return false;
    }
    setMessages((cur) => mergeMessages(cur, [data as ChatMessage]));
    return true;
  };

  const react = useCallback(
    async (m: ChatMessage, emoji: string) => {
      // Mostra na hora; o tempo real confirma (ou desfaz, se der erro).
      setMessages((cur) =>
        cur.map((x) => {
          if (x.id !== m.id) return x;
          const without = x.reactions
            .map((r) => (r.mine ? { ...r, count: r.count - 1, mine: false, users: r.users.filter((u) => u !== me.nickname) } : r))
            .filter((r) => r.count > 0);
          if (!emoji) return { ...x, reactions: without };
          const has = without.find((r) => r.emoji === emoji);
          const reactions = has
            ? without.map((r) => (r.emoji === emoji ? { ...r, count: r.count + 1, mine: true, users: [...r.users, me.nickname] } : r))
            : [...without, { emoji, count: 1, mine: true, users: [me.nickname] }];
          return { ...x, reactions };
        }),
      );
      const { error } = await supabaseBrowser().rpc("react_message", { p_id: m.id, p_emoji: emoji });
      if (error) {
        toast(errorMessage(error), "erro");
        void sync();
      }
    },
    [me.nickname, toast, sync],
  );

  const removeMessage = async (m: ChatMessage, forAll: boolean) => {
    const supabase = supabaseBrowser();
    const { data, error } = await supabase.rpc("delete_message", { p_id: m.id, p_for_all: forAll });
    if (error) return toast(errorMessage(error), "erro");
    const files = (data ?? []) as string[];
    if (files.length) void removeChatFiles(files);
    if (forAll) {
      void sync();
      toast("Mensagem apagada para todos");
    } else {
      setMessages((cur) => cur.filter((x) => x.id !== m.id));
      toast("Mensagem apagada para você");
    }
  };

  const favorite = async (m: ChatMessage) => {
    const { data, error } = await supabaseBrowser().rpc("toggle_favorite_message", { p_id: m.id });
    if (error) return toast(errorMessage(error), "erro");
    setMessages((cur) => cur.map((x) => (x.id === m.id ? { ...x, favorite: !!data } : x)));
    toast(data ? "Mensagem favoritada" : "Tirada das favoritas");
  };

  const pin = async (m: ChatMessage) => {
    const { error } = await supabaseBrowser().rpc("pin_message", { p_id: m.id, p_pin: !m.pinned });
    if (error) return toast(errorMessage(error), "erro");
    void sync();
    void refreshHeader();
    toast(m.pinned ? "Mensagem desafixada" : "Mensagem fixada no topo");
  };

  const copy = async (m: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(m.content ?? "");
      toast("Texto copiado");
    } catch {
      toast("Não deu para copiar neste aparelho.", "erro");
    }
  };

  const setFlag = async (flag: string, value: boolean, until?: string | null) => {
    const { error } = await supabaseBrowser().rpc("set_conversation_flag", { p_conv: id, p_flag: flag, p_value: value, p_until: until ?? null });
    if (error) return toast(errorMessage(error), "erro");
    if (flag === "unread") {
      router.push("/social/chat");
      return;
    }
    if (flag === "clear") {
      setMessages([]);
      setHasMore(false);
      toast("Conversa limpa para você");
      return;
    }
    if (flag === "archive" && value) {
      toast("Conversa arquivada");
      router.push("/social/chat");
      return;
    }
    void refreshHeader();
    toast(
      {
        mute: value ? "Notificações silenciadas" : "Notificações ativadas",
        pin: value ? "Conversa fixada" : "Conversa desafixada",
        favorite: value ? "Adicionada às favoritas" : "Tirada das favoritas",
        archive: "Conversa desarquivada",
      }[flag] ?? "Pronto",
    );
  };

  const runSearch = async (q: string) => {
    setSearch({ q, results: search?.results ?? [] });
    if (q.trim().length < 2) return setSearch({ q, results: [] });
    const { data } = await supabaseBrowser().rpc("chat_search_in", { p_conv: id, p_query: q });
    setSearch((s) => (s && s.q === q ? { q, results: (data ?? []) as NonNullable<typeof search>["results"] } : s));
  };

  // ---------------------------------------------------------------- tela

  const typingNames = Object.values(typing).map((t) => t.name);
  const subtitle = typingNames.length
    ? group
      ? `${typingNames.slice(0, 2).join(", ")}${typingNames.length > 2 ? " e outros" : ""} ${typingNames.length > 1 ? "estão" : "está"} digitando…`
      : "digitando…"
    : header.partner
      ? header.partner.availability
        ? AVAILABILITY_LABEL[header.partner.availability]
        : "toque para ver os dados"
      : `${header.members_count} integrantes${header.online_count ? ` · ${header.online_count} online` : ""}`;
  const title = header.partner?.nickname ?? header.title ?? "Grupo";

  const rows = useMemo(() => {
    const out: { m: ChatMessage; day: string | null; first: boolean; last: boolean; unread: boolean }[] = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      const prev = messages[i - 1];
      const next = messages[i + 1];
      const day = !prev || dayKey(prev.created_at) !== dayKey(m.created_at) ? dayLabel(m.created_at) : null;
      out.push({ m, day, first: !sameRun(prev, m) || !!day, last: !sameRun(m, next), unread: m.id === firstUnreadId });
    }
    return out;
  }, [messages, firstUnreadId]);

  return (
    <div
      className="fixed inset-x-0 top-0 z-40 flex flex-col bg-noite"
      style={{ height: vv.h ? `${vv.h}px` : "100dvh", transform: vv.top ? `translateY(${vv.top}px)` : undefined }}
    >
      <div className="mx-auto flex h-full w-full max-w-[480px] flex-col">
        {/* Cabeçalho fixo */}
        <header className="flex shrink-0 items-center gap-1 bg-uva px-1.5 pb-2 pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top)+0.5rem)]">
          {search ? (
            <>
              <button type="button" aria-label="Fechar busca" onClick={() => setSearch(null)} className="flex size-11 items-center justify-center text-xl">
                ←
              </button>
              <input
                autoFocus
                type="search"
                value={search.q}
                onChange={(e) => void runSearch(e.target.value)}
                placeholder="Buscar nesta conversa"
                className="h-10 min-w-0 flex-1 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
              />
            </>
          ) : (
            <>
              <Link href="/social/chat" aria-label="Voltar para as conversas" className="flex size-11 shrink-0 items-center justify-center text-2xl text-texto no-underline">
                ←
              </Link>
              <button type="button" onClick={() => setPanel("info")} className="flex min-w-0 flex-1 items-center gap-2.5 text-left" aria-label={`Dados de ${title}`}>
                <span className="relative">
                  {header.partner ? (
                    <Avatar name={header.partner.nickname} url={header.partner.avatar_url} role={header.partner.role} size={40} />
                  ) : (
                    <ConvAvatar c={{ kind: header.kind, title, avatar_url: header.avatar_url, partner_role: null }} size={40} />
                  )}
                </span>
                <span className="flex min-w-0 flex-col">
                  <strong className="truncate text-[17px] leading-tight">{title}</strong>
                  <span className={`truncate text-xs ${typingNames.length ? "text-mar" : "text-texto-3"}`}>{subtitle}</span>
                </span>
              </button>
              <button type="button" aria-label="Buscar na conversa" onClick={() => setSearch({ q: "", results: [] })} className="flex size-11 shrink-0 items-center justify-center text-texto-2">
                <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-4-4" />
                </svg>
              </button>
              <button type="button" aria-label="Menu da conversa" onClick={() => setPanel("menu")} className="flex size-11 shrink-0 items-center justify-center text-2xl text-texto-2">
                ⋮
              </button>
            </>
          )}
        </header>

        {search ? (
          <div className="max-h-[50%] shrink-0 overflow-y-auto border-b border-uva-clara bg-uva">
            {search.q.trim().length >= 2 && search.results.length === 0 ? (
              <p className="p-3 text-sm text-texto-3">Nada encontrado.</p>
            ) : null}
            <ul>
              {search.results.map((r) => (
                <li key={r.message_id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch(null);
                      void jumpTo(r.message_id);
                    }}
                    className="flex w-full flex-col border-b border-uva-clara px-3 py-2 text-left"
                  >
                    <span className="flex justify-between text-xs text-texto-3">
                      <strong className="text-texto-2">{r.sender_nickname}</strong>
                      {dayLabel(r.created_at)}
                    </span>
                    <span className="line-clamp-2 text-sm">{r.content}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {header.pinned.length && !search ? (
          <button
            type="button"
            onClick={() => void jumpTo(header.pinned[0].id)}
            className="flex shrink-0 items-center gap-2 border-b border-uva-clara bg-uva/80 px-3 py-2 text-left text-sm"
          >
            <span aria-hidden>📌</span>
            <span className="min-w-0 flex-1 truncate">
              <strong>{header.pinned[0].sender_nickname}:</strong> {header.pinned[0].preview}
            </span>
            {header.pinned.length > 1 ? <span className="text-xs text-texto-3">+{header.pinned.length - 1}</span> : null}
          </button>
        ) : null}

        {/* Mensagens (só esta parte rola) */}
        <div className="relative min-h-0 flex-1">
          <div
            ref={scroller}
            onScroll={onScroll}
            className="h-full overflow-y-auto overscroll-contain px-2 pb-2 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-2"
            role="log"
            aria-live="polite"
            aria-label="Mensagens"
          >
            {hasMore ? (
              <p className="py-3 text-center text-xs text-texto-3">{loadingOlder ? "Carregando mensagens antigas…" : "Role para cima para ver mais"}</p>
            ) : messages.length ? (
              <p className="mx-auto my-3 max-w-[300px] rounded-xl bg-uva px-3 py-2 text-center text-xs text-texto-3">
                🔒 Só {group ? "os integrantes" : "vocês dois"} leem esta conversa. A staff só vê uma mensagem se ela for denunciada.
              </p>
            ) : null}
            {messages.length === 0 ? (
              <p className="mt-10 text-center text-texto-3">
                {header.partner ? `Mande a primeira mensagem para ${header.partner.nickname}.` : "Ninguém falou nada ainda. Comece a conversa!"}
              </p>
            ) : null}
            {rows.map(({ m, day, first, last, unread }) => (
              <Fragment key={m.id}>
                {day ? (
                  <div className="sticky top-1 z-10 my-2 flex justify-center">
                    <span className="rounded-full bg-uva-clara/95 px-3 py-1 text-xs font-bold text-texto-2 shadow">{day}</span>
                  </div>
                ) : null}
                {unread ? (
                  <div id="unread-mark" className="my-2 rounded-full bg-uva py-1 text-center text-xs font-bold text-lilas">
                    Mensagens não lidas
                  </div>
                ) : null}
                <Bubble
                  m={m}
                  mine={m.sender.id === me.id}
                  group={group}
                  firstOfRun={first}
                  lastOfRun={last}
                  receipt={m.sender.id === me.id ? receiptOf(m, header.reads, showRead) : null}
                  highlighted={highlight === m.id}
                  onMenu={setMenuFor}
                  onReply={(x) => header.can_post && setMode({ kind: "reply", m: x })}
                  onJump={(x) => void jumpTo(x)}
                  onReact={(x, e) => void react(x, e)}
                  onRetry={retry}
                  progress={progress[m.id]}
                  onOpenMedia={openMedia}
                  onCancelUpload={cancelUpload}
                  isAdmin={header.is_admin}
                  onPollVote={votePoll}
                  onPollClose={closePoll}
                />
              </Fragment>
            ))}
          </div>
          {!atBottom || detached || newCount ? (
            <button
              type="button"
              onClick={() => void backToEnd()}
              aria-label={newCount ? `${newCount} mensagens novas. Ir para o fim` : "Ir para o fim"}
              className="absolute bottom-3 right-3 flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-uva-clara px-3 text-texto shadow-lg"
            >
              {newCount ? <span className="rounded-full bg-mar px-1.5 text-xs font-bold text-mar-tinta">{newCount}</span> : null}
              <span aria-hidden>↓</span>
            </button>
          ) : null}
        </div>

        {/* Compositor */}
        <div
          className={`shrink-0 bg-noite px-2 pt-1.5 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] ${
            vv.keyboard ? "pb-1.5" : "pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
          }`}
        >
          {header.can_post ? (
            mounted ? (
              <Composer
                conversationId={id}
                meId={me.id}
                mode={mode}
                onCancelMode={() => setMode(null)}
                onSend={send}
                onEdit={edit}
                onTyping={() => sendTyping()}
                onFocus={() => {
                  if (atBottomRef.current) setTimeout(() => scrollToBottom(), 250);
                }}
                onFiles={(files, source) => setAttachFiles({ files, source })}
                onVoice={(v) => sendJob(voiceJob(v), null)}
                onSticker={sendSticker}
                onGif={sendGif}
                voiceMaxSeconds={limits.voice_max_seconds}
                onPoll={() => setPollOpen(true)}
                members={members ?? []}
              />
            ) : (
              <div className="h-11" />
            )
          ) : (
            <p className="rounded-2xl bg-uva p-3 text-center text-sm text-texto-2">
              {header.partner
                ? `${header.partner.nickname} só recebe mensagens de amigos. Peça amizade pelo perfil.`
                : header.me.silenced_until
                  ? `🔇 A administração silenciou você neste grupo até ${dayLabel(header.me.silenced_until).toLowerCase()} às ${hourMinute(header.me.silenced_until)}. Você ainda lê e reage.`
                  : "Só os administradores podem escrever aqui agora."}
            </p>
          )}
        </div>
      </div>

      <MessageMenu
        m={menuFor}
        meId={me.id}
        header={header}
        onClose={() => setMenuFor(null)}
        onReact={(m, e) => void react(m, e)}
        onReply={(m) => setMode({ kind: "reply", m })}
        onCopy={(m) => void copy(m)}
        onForward={(m) => setSheet({ kind: "forward", m })}
        onFavorite={(m) => void favorite(m)}
        onEdit={(m) => setMode({ kind: "edit", m })}
        onPin={(m) => void pin(m)}
        onInfo={(m) => setSheet({ kind: "info", m })}
        onReport={(m) => setSheet({ kind: "report", m })}
        onDelete={(m) => setSheet({ kind: "delete", m })}
        onDownload={(m) => {
          const meta = metaOf(m);
          const path = meta.files?.[0];
          if (!path) return;
          const name = meta.name ?? `braets-${m.id.slice(0, 8)}.${path.split(".").pop() ?? "bin"}`;
          void downloadFile("chat", path, name).catch((e: Error) => toast(e.message, "erro"));
        }}
        onStickerFavorite={async (m) => {
          const sid = (m.metadata as { sticker_id?: string } | null)?.sticker_id;
          if (!sid) return;
          const { data, error } = await supabaseBrowser().rpc("toggle_sticker_favorite", { p_id: sid });
          if (error) return toast(errorMessage(error), "erro");
          toast(data ? "Figurinha nas suas favoritas" : "Figurinha tirada das favoritas");
        }}
        onStickerSave={(m) => setSaveSticker((m.metadata as { sticker_id?: string } | null)?.sticker_id ?? null)}
      />
      <SaveStickerSheet stickerId={saveSticker} onClose={() => setSaveSticker(null)} />
      <DeleteSheet m={sheet?.kind === "delete" ? sheet.m : null} meId={me.id} isAdmin={header.is_admin} onClose={() => setSheet(null)} onDelete={removeMessage} />
      <ForwardSheet m={sheet?.kind === "forward" ? sheet.m : null} currentId={id} onClose={() => setSheet(null)} />
      <InfoSheet m={sheet?.kind === "info" ? sheet.m : null} showRead={showRead} onClose={() => setSheet(null)} />
      <ReportSheet m={sheet?.kind === "report" ? sheet.m : null} onClose={() => setSheet(null)} />
      <ConversationMenu
        open={panel === "menu"}
        header={header}
        onClose={() => setPanel(null)}
        onFlag={setFlag}
        onInfo={() => setPanel("info")}
        onFavorites={() => setPanel("favorites")}
      />
      <AttachPreview
        files={attachFiles?.files ?? null}
        source={attachFiles?.source ?? "media"}
        maxMb={limits.media_max_mb}
        onClose={() => setAttachFiles(null)}
        onSend={sendJobs}
      />
      {viewIndex >= 0 ? (
        <MediaViewer list={viewList} index={viewIndex} onIndex={(i) => setViewer(viewList[i]?.id ?? null)} onClose={() => setViewer(null)} />
      ) : null}
      <ConversationInfo
        open={panel === "info"}
        header={header}
        meId={me.id}
        members={members}
        onClose={() => setPanel(null)}
        onJump={(x) => void jumpTo(x)}
        onChanged={() => {
          void refreshHeader();
          void loadMembers();
          void sync();
        }}
      />
      <PollSheet open={pollOpen} onClose={() => setPollOpen(false)} onCreate={sendPoll} />
      <FavoritesSheet open={panel === "favorites"} conversationId={id} onClose={() => setPanel(null)} onJump={(x) => void jumpTo(x)} />
    </div>
  );
}
