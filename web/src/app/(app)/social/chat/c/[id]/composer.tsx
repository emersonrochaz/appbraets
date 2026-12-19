"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EmojiPicker } from "@/components/emoji-picker";
import { draftKey, type ChatMessage } from "@/lib/chat";
import { previewKind } from "./bubble";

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
  extra,
}: {
  conversationId: string;
  meId: string;
  mode: ComposerMode;
  onCancelMode: () => void;
  onSend: (text: string) => void;
  onEdit: (m: ChatMessage, text: string) => Promise<boolean>;
  onTyping: () => void;
  onFocus?: () => void;
  /** Botões a mais à esquerda (anexos, a partir da Fase 2). */
  extra?: ReactNode;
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
  const area = useRef<HTMLTextAreaElement>(null);
  const [draftBeforeEdit, setDraftBeforeEdit] = useState<string | null>(null);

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
    try {
      localStorage.removeItem(draftKey(conversationId));
    } catch {
      // sem armazenamento local
    }
    onSend(value);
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

  const canSend = text.trim().length > 0 && !busy;

  return (
    <div className="flex flex-col gap-1.5">
      {mode ? (
        <div className="flex items-center gap-2 rounded-xl bg-uva px-3 py-2">
          <span className="flex min-w-0 flex-1 flex-col border-l-4 border-lilas pl-2 text-sm">
            <strong className="text-lilas">
              {mode.kind === "edit" ? "Editando mensagem" : `Respondendo ${mode.m.sender.id === meId ? "a você" : mode.m.sender.nickname}`}
            </strong>
            <span className="truncate text-texto-2">{mode.m.content ?? previewKind(mode.m.kind)}</span>
          </span>
          <button type="button" onClick={onCancelMode} aria-label="Cancelar" className="flex size-9 shrink-0 items-center justify-center rounded-full text-lg text-texto-2">
            ✕
          </button>
        </div>
      ) : null}

      {emojis ? (
        <div className="rounded-2xl bg-uva p-2">
          <EmojiPicker onPick={insert} />
        </div>
      ) : null}

      <form
        className="flex items-end gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {extra}
        <div className="flex min-h-11 min-w-0 flex-1 items-end rounded-[22px] border border-borda bg-uva-clara pl-1 focus-within:border-lilas">
          <button
            type="button"
            onClick={() => setEmojis((v) => !v)}
            aria-label={emojis ? "Fechar emojis" : "Emojis"}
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
              onFocus?.();
            }}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value) onTyping();
            }}
            onKeyDown={(e) => {
              const desktop = window.matchMedia("(pointer: fine)").matches;
              if (e.key === "Enter" && !e.shiftKey && desktop && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
              if (e.key === "Escape" && mode) onCancelMode();
            }}
            placeholder="Mensagem"
            className="max-h-[150px] min-w-0 flex-1 resize-none bg-transparent py-2.5 pr-3 text-[16px] leading-[22px] text-texto placeholder:text-texto-3 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!canSend}
          aria-label={mode?.kind === "edit" ? "Salvar edição" : "Enviar"}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-roxo text-white transition-opacity disabled:opacity-40"
        >
          {mode?.kind === "edit" ? (
            "✓"
          ) : (
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M3.4 20.4l17.45-7.48a1 1 0 0 0 0-1.84L3.4 3.6a.99.99 0 0 0-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z" />
            </svg>
          )}
        </button>
      </form>
      {text.length > MAX - 200 ? <span className="self-end text-xs text-texto-3">{text.length}/{MAX}</span> : null}
    </div>
  );
}
