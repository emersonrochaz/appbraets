"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { rememberEmoji } from "@/components/emoji-picker";
import { Avatar } from "@/components/ui";
import { draftKey, URL_RE, type ChatMessage, type GroupMember, type LinkPreview } from "@/lib/chat";
import { ACCEPT } from "@/lib/chat-media";
import type { Sticker } from "@/lib/stickers";
import { quoteText } from "./bubble";
import { ReplyThumb } from "./media";
import { ExpressionPanel, type RecentGif } from "./expressions";
import { fetchLinkPreview } from "../../link-preview";
import { SendIcon, VoiceRecorder, type VoiceResult } from "./voice";

const MAX = 4000;

export type ComposerMode = { kind: "reply"; m: ChatMessage } | { kind: "edit"; m: ChatMessage } | null;

/**
 * Compositor: texto em várias linhas (cresce até 6), rascunho guardado por conversa,
 * emojis, prévia da resposta/edição com cancelar. Enter envia no computador; no celular
 * Enter quebra a linha e o botão envia.
 */
export function Composer({
  conversationId,
  meId,
  mode,
  onCancelMode,
  onSend,
  onEdit,
  onTyping,
  onFocus,
  onFiles,
  onVoice,
  onSticker,
  onGif,
  voiceMaxSeconds,
  onPoll,
  onGift,
  members = [],
}: {
  conversationId: string;
  meId: string;
  mode: ComposerMode;
  onCancelMode: () => void;
  onSend: (text: string, link: LinkPreview | null) => void;
  onEdit: (m: ChatMessage, text: string) => Promise<boolean>;
  onTyping: () => void;
  onFocus?: () => void;
  /** Arquivos escolhidos (fotos/vídeos/documentos/áudio): abre a prévia com legenda. */
  onFiles: (files: File[], source: "media" | "doc" | "audio" | "gif") => void;
  onVoice: (v: VoiceResult) => void;
  onSticker: (s: Sticker) => void;
  onGif: (g: RecentGif) => void;
  voiceMaxSeconds: number;
  /** Abre a criação de enquete. */
  onPoll?: () => void;
  onGift?: () => void;
  /** Integrantes do grupo para sugerir ao digitar @ (vazio na conversa privada). */
  members?: GroupMember[];
}) {
  const [text, setText] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem(draftKey(conversationId)) ?? "";
    } catch {
      return "";
    }
  });
  const [emojis, setEmojis] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attach, setAttach] = useState(false);
  const [recording, setRecording] = useState(false);
  const pickMedia = useRef<HTMLInputElement>(null);
  const pickCamera = useRef<HTMLInputElement>(null);
  const pickVideo = useRef<HTMLInputElement>(null);
  const pickDoc = useRef<HTMLInputElement>(null);
  const pickAudio = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [draftBeforeEdit, setDraftBeforeEdit] = useState<string | null>(null);
  const [caret, setCaret] = useState(0);
  const [link, setLink] = useState<LinkPreview | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  // Prévia do primeiro link do texto (busca no servidor do app, depois de parar de digitar).
  const firstUrl = mode?.kind === "edit" ? null : (text.match(URL_RE)?.[0] ?? null);
  useEffect(() => {
    if (!firstUrl || firstUrl === dismissed) return;
    let alive = true;
    const t = setTimeout(() => {
      void fetchLinkPreview(firstUrl)
        .then((p) => alive && setLink(p))
        .catch(() => alive && setLink(null));
    }, 700);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [firstUrl, dismissed]);
  const shownLink = link && firstUrl && link.url === firstUrl && dismissed !== firstUrl ? link : null;

  // Menção: "@ana" logo antes do cursor mostra os integrantes que combinam.
  const mention = members.length ? /(?:^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{0,50})$/.exec(text.slice(0, caret)) : null;
  const mentionQuery = mention ? mention[1].toLowerCase() : null;
  const suggestions =
    mentionQuery === null
      ? []
      : members
          .filter((u) => u.id !== meId && (u.username.toLowerCase().includes(mentionQuery) || u.nickname.toLowerCase().includes(mentionQuery)))
          .slice(0, 6);
  const pickMention = (u: GroupMember) => {
    const before = text.slice(0, caret).replace(/@([A-Za-z0-9_.]{0,50})$/, `@${u.username} `);
    const next = (before + text.slice(caret)).slice(0, MAX);
    setText(next);
    setCaret(before.length);
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = before.length;
    });
  };

  // Editar: o texto da mensagem vai para a caixa (o rascunho volta depois).
  const editingId = mode?.kind === "edit" ? mode.m.id : null;
  const [lastEditing, setLastEditing] = useState<string | null>(null);
  if (editingId !== lastEditing) {
    setLastEditing(editingId);
    if (editingId && mode?.kind === "edit") {
      setDraftBeforeEdit(text);
      setText(mode.m.content ?? "");
    } else if (draftBeforeEdit !== null) {
      setText(draftBeforeEdit);
      setDraftBeforeEdit(null);
    }
  }

  useEffect(() => {
    if (mode) area.current?.focus();
  }, [mode]);

  // Rascunho por conversa (não guarda o texto de uma edição).
  useEffect(() => {
    if (editingId) return;
    const t = setTimeout(() => {
      try {
        if (text) localStorage.setItem(draftKey(conversationId), text);
        else localStorage.removeItem(draftKey(conversationId));
      } catch {
        // sem armazenamento local
      }
    }, 300);
    return () => clearTimeout(t);
  }, [text, conversationId, editingId]);

  // Altura automática até 6 linhas.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 6 * 22 + 18)}px`;
  }, [text]);

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    if (mode?.kind === "edit") {
      if (value === (mode.m.content ?? "").trim()) return onCancelMode();
      setBusy(true);
      const ok = await onEdit(mode.m, value);
      setBusy(false);
      if (ok) onCancelMode();
      return;
    }
    setText("");
    setLink(null);
    setDismissed(null);
    try {
      localStorage.removeItem(draftKey(conversationId));
    } catch {
      // sem armazenamento local
    }
    onSend(value, shownLink && value.includes(shownLink.url) ? shownLink : null);
    area.current?.focus();
  };

  const insert = (s: string) => {
    const el = area.current;
    if (!el) return setText((t) => (t + s).slice(0, MAX));
    const startPos = el.selectionStart ?? text.length;
    const endPos = el.selectionEnd ?? text.length;
    const next = (text.slice(0, startPos) + s + text.slice(endPos)).slice(0, MAX);
    setText(next);
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = startPos + s.length;
    });
  };

  const openPicker = (key: "media" | "camera" | "video" | "doc" | "audio" | "poll" | "gift") => {
    if (key === "poll") return onPoll?.();
    if (key === "gift") return onGift?.();
    ({ media: pickMedia, camera: pickCamera, video: pickVideo, doc: pickDoc, audio: pickAudio })[key].current?.click();
  };

  const canSend = text.trim().length > 0 && !busy;
  const showMic = !text.trim() && mode?.kind !== "edit";

  const pick = (e: React.ChangeEvent<HTMLInputElement>, source: "media" | "doc" | "audio") => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length) onFiles(files.slice(0, 10), source);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {mode ? (
        <div className="flex items-center gap-2 rounded-xl bg-uva px-3 py-2">
          <span className="flex min-w-0 flex-1 flex-col border-l-4 border-lilas pl-2 text-sm">
            <strong className="text-lilas">
              {mode.kind === "edit" ? "Editando mensagem" : `Respondendo ${mode.m.sender.id === meId ? "a você" : mode.m.sender.nickname}`}
            </strong>
            <span className="truncate text-texto-2">{quoteText(mode.m)}</span>
          </span>
          {mode.kind === "reply" ? <ReplyThumb kind={mode.m.kind} metadata={mode.m.metadata} size={44} /> : null}
          <button type="button" onClick={onCancelMode} aria-label="Cancelar" className="flex size-9 shrink-0 items-center justify-center rounded-full text-lg text-texto-2">
            ✕
          </button>
        </div>
      ) : null}

      {emojis ? (
        <ExpressionPanel
          conversationId={conversationId}
          onEmoji={(e) => {
            rememberEmoji(e);
            insert(e);
          }}
          onSticker={(st) => onSticker(st)}
          onGif={(g) => {
            setEmojis(false);
            onGif(g);
          }}
          onGifFile={(f) => {
            setEmojis(false);
            onFiles([f], "gif");
          }}
        />
      ) : null}

      {attach ? (
        <div role="menu" aria-label="Anexar" className="grid grid-cols-3 gap-1 rounded-2xl bg-uva p-2">
          {(
            [
              ["🖼️", "Galeria", "media"],
              ["📷", "Câmera", "camera"],
              ["🎥", "Vídeo", "video"],
              ["📄", "Documento", "doc"],
              ["🎵", "Áudio", "audio"],
              ...(onPoll ? ([["📊", "Enquete", "poll"]] as const) : []),
              ...(onGift ? ([["🎁", "Presente", "gift"]] as const) : []),
            ] as const
          ).map(([icon, label, key]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={() => {
                setAttach(false);
                openPicker(key);
              }}
              className="flex flex-col items-center gap-1 rounded-xl py-2 text-xs text-texto-2 hover:bg-uva-clara"
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-uva-clara text-xl">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <input ref={pickMedia} type="file" accept={ACCEPT.media} multiple hidden onChange={(e) => pick(e, "media")} />
      <input ref={pickCamera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e, "media")} />
      <input ref={pickVideo} type="file" accept="video/*" capture="environment" hidden onChange={(e) => pick(e, "media")} />
      <input ref={pickDoc} type="file" accept={ACCEPT.doc} multiple hidden onChange={(e) => pick(e, "doc")} />
      <input ref={pickAudio} type="file" accept={ACCEPT.audio} hidden onChange={(e) => pick(e, "audio")} />

      {suggestions.length ? (
        <ul role="listbox" aria-label="Mencionar" className="flex max-h-56 flex-col overflow-y-auto rounded-2xl bg-uva p-1">
          {suggestions.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickMention(u)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-uva-clara"
              >
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={32} />
                <span className="flex min-w-0 flex-col">
                  <strong className="truncate text-sm">{u.nickname}</strong>
                  <span className="truncate text-xs text-texto-3">@{u.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {shownLink ? (
        <div className="flex items-center gap-2 rounded-xl border-l-4 border-mar bg-uva px-3 py-2">
          <span className="flex min-w-0 flex-1 flex-col text-sm">
            {shownLink.site ? <span className="text-xs text-texto-3">{shownLink.site}</span> : null}
            <strong className="truncate">{shownLink.title}</strong>
            {shownLink.description ? <span className="line-clamp-1 text-xs text-texto-2">{shownLink.description}</span> : null}
          </span>
          <button type="button" onClick={() => setDismissed(firstUrl)} aria-label="Tirar a prévia do link" className="flex size-9 shrink-0 items-center justify-center rounded-full text-lg text-texto-2">
            ✕
          </button>
        </div>
      ) : null}

      <form
        className="flex items-end gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {recording ? null : (
          <div className="flex min-h-11 min-w-0 flex-1 items-end rounded-[22px] border border-borda bg-uva-clara pl-1 focus-within:border-lilas">
            <button
              type="button"
              onClick={() => {
                setAttach(false);
                setEmojis((v) => !v);
              }}
              aria-label={emojis ? "Fechar emojis, GIFs e figurinhas" : "Emojis, GIFs e figurinhas"}
              aria-pressed={emojis}
              className="flex size-10 shrink-0 items-center justify-center text-xl"
            >
              {emojis ? "⌨️" : "😊"}
            </button>
            <label htmlFor={`composer-${conversationId}`} className="sr-only">
              Mensagem
            </label>
            <textarea
              id={`composer-${conversationId}`}
              ref={area}
              rows={1}
              value={text}
              maxLength={MAX}
              enterKeyHint="send"
              onFocus={() => {
                setEmojis(false);
                setAttach(false);
                onFocus?.();
              }}
              onChange={(e) => {
                setText(e.target.value);
                setCaret(e.target.selectionStart ?? e.target.value.length);
                if (e.target.value) onTyping();
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onKeyDown={(e) => {
                const desktop = window.matchMedia("(pointer: fine)").matches;
                if (e.key === "Enter" && suggestions.length && !e.shiftKey) {
                  e.preventDefault();
                  pickMention(suggestions[0]);
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey && desktop && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
                if (e.key === "Escape" && mode) onCancelMode();
              }}
              placeholder="Mensagem"
              className="max-h-[150px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-[22px] text-texto placeholder:text-texto-3 focus:outline-none"
            />
            {mode?.kind !== "edit" ? (
              <button
                type="button"
                onClick={() => {
                  setEmojis(false);
                  setAttach((v) => !v);
                }}
                aria-label="Anexar"
                aria-expanded={attach}
                className="flex size-10 shrink-0 items-center justify-center text-texto-2"
              >
                <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9-9a3.7 3.7 0 0 1 5.2 5.2l-9 9a1.8 1.8 0 0 1-2.6-2.6l8.3-8.3" />
                </svg>
              </button>
            ) : null}
          </div>
        )}
        {showMic ? (
          <VoiceRecorder
            maxSeconds={voiceMaxSeconds}
            onSend={onVoice}
            onActive={(a) => {
              setRecording(a);
              if (a) {
                setEmojis(false);
                setAttach(false);
              }
            }}
          />
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label={mode?.kind === "edit" ? "Salvar edição" : "Enviar"}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-roxo text-white transition-opacity disabled:opacity-40"
          >
            {mode?.kind === "edit" ? "✓" : <SendIcon />}
          </button>
        )}
      </form>
      {text.length > MAX - 200 ? <span className="self-end text-xs text-texto-3">{text.length}/{MAX}</span> : null}
    </div>
  );
}
