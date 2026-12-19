"use client";
import { useState } from "react";
import { Sheet } from "@/components/overlay";
import { Button, Field, inputClass } from "@/components/ui";
import type { ChatMessage, PollMeta } from "@/lib/chat";

const MAX_OPTIONS = 12;

/** Criar enquete (RF-17): pergunta, 2 a 12 opções, uma ou várias respostas. */
export function PollSheet({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (p: PollMeta) => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setQuestion("");
    setOptions(["", ""]);
    setMultiple(false);
    setError(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const setOption = (i: number, v: string) =>
    setOptions((cur) => {
      const next = cur.map((o, j) => (j === i ? v : o));
      // Como no WhatsApp: ao escrever na última, aparece outra vazia.
      if (i === next.length - 1 && v.trim() && next.length < MAX_OPTIONS) next.push("");
      return next;
    });

  const create = () => {
    const q = question.trim();
    const opts = options.map((o) => o.trim()).filter(Boolean);
    if (!q) return setError("Escreva a pergunta.");
    if (opts.length < 2) return setError("Coloque pelo menos 2 opções.");
    if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return setError("Há opções repetidas.");
    onCreate({ question: q, options: opts, multiple });
    close();
  };

  return (
    <Sheet open={open} onClose={close} title="Criar enquete">
      <Field label="Pergunta">
        <input className={inputClass} value={question} maxLength={200} onChange={(e) => setQuestion(e.target.value)} placeholder="Ex.: Que dia fazemos o evento?" />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold text-texto-2">Opções</legend>
        {options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              className={inputClass}
              value={o}
              maxLength={100}
              aria-label={`Opção ${i + 1}`}
              placeholder={`Opção ${i + 1}`}
              onChange={(e) => setOption(i, e.target.value)}
            />
            {options.length > 2 ? (
              <button
                type="button"
                aria-label={`Tirar opção ${i + 1}`}
                onClick={() => setOptions((cur) => cur.filter((_, j) => j !== i))}
                className="flex size-10 shrink-0 items-center justify-center rounded-full text-texto-2"
              >
                ✕
              </button>
            ) : null}
          </div>
        ))}
        <span className="text-xs text-texto-3">Até {MAX_OPTIONS} opções.</span>
      </fieldset>
      <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-uva-clara px-3">
        <span>Permitir várias respostas</span>
        <input type="checkbox" role="switch" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} className="size-5 accent-roxo" />
      </label>
      {error ? <p className="text-sm text-coral">{error}</p> : null}
      <Button onClick={create}>Enviar enquete</Button>
    </Sheet>
  );
}

/** Enquete dentro do balão: votar, mudar o voto, ver quem votou, encerrar. */
export function PollBody({
  m,
  mine,
  canClose,
  onVote,
  onClose,
}: {
  m: ChatMessage;
  mine: boolean;
  canClose: boolean;
  onVote: (m: ChatMessage, options: number[]) => void;
  onClose: (m: ChatMessage) => void;
}) {
  const [showVotes, setShowVotes] = useState(false);
  const meta = (m.metadata ?? {}) as Partial<PollMeta>;
  const options = Array.isArray(meta.options) ? meta.options : [];
  const poll = m.poll ?? { counts: options.map(() => 0), names: options.map(() => []), mine: [], voters: 0 };
  const closed = !!meta.closed_at;
  const disabled = closed || !!m.local;
  const max = Math.max(1, ...poll.counts);

  const toggle = (i: number) => {
    if (disabled) return;
    const has = poll.mine.includes(i);
    const next = meta.multiple ? (has ? poll.mine.filter((x) => x !== i) : [...poll.mine, i].sort((a, b) => a - b)) : has ? [] : [i];
    onVote(m, next);
  };

  return (
    <div className="flex min-w-[230px] flex-col gap-2 px-1 pb-1 pt-0.5" onPointerDown={(e) => e.stopPropagation()}>
      <strong className="text-[15px] leading-snug">📊 {meta.question}</strong>
      <span className={`text-xs ${mine ? "text-white/75" : "text-texto-3"}`}>
        {closed ? "Enquete encerrada" : meta.multiple ? "Escolha uma ou mais opções" : "Escolha uma opção"}
      </span>
      <ul className="flex flex-col gap-2">
        {options.map((o, i) => {
          const count = poll.counts[i] ?? 0;
          const chosen = poll.mine.includes(i);
          return (
            <li key={i}>
              <button
                type="button"
                role={meta.multiple ? "checkbox" : "radio"}
                aria-checked={chosen}
                aria-label={`${o}: ${count} ${count === 1 ? "voto" : "votos"}`}
                disabled={disabled}
                onClick={() => toggle(i)}
                className="flex w-full flex-col gap-1 text-left disabled:cursor-default"
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={`flex size-5 shrink-0 items-center justify-center border-2 text-[11px] ${meta.multiple ? "rounded-md" : "rounded-full"} ${
                      chosen ? "border-mar bg-mar text-mar-tinta" : mine ? "border-white/70" : "border-texto-3"
                    }`}
                  >
                    {chosen ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1 break-words">{o}</span>
                  <span className="text-sm font-bold">{count}</span>
                </span>
                <span aria-hidden className={`ml-7 h-1.5 overflow-hidden rounded-full ${mine ? "bg-white/25" : "bg-noite/40"}`}>
                  <span className="block h-full rounded-full bg-mar transition-[width]" style={{ width: `${(count / max) * 100}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <button type="button" onClick={() => setShowVotes((v) => !v)} disabled={!poll.voters} className="font-bold underline-offset-2 hover:underline disabled:opacity-60">
          {poll.voters ? `${showVotes ? "Esconder" : "Ver"} votos (${poll.voters} ${poll.voters === 1 ? "pessoa" : "pessoas"})` : "Ninguém votou ainda"}
        </button>
        {canClose && !closed && !m.local ? (
          <button type="button" onClick={() => onClose(m)} className="font-bold text-sol">
            Encerrar
          </button>
        ) : null}
      </div>
      {showVotes ? (
        <ul className={`flex flex-col gap-1 rounded-xl p-2 text-sm ${mine ? "bg-black/20" : "bg-noite/30"}`}>
          {options.map((o, i) =>
            poll.names[i]?.length ? (
              <li key={i}>
                <strong>{o}:</strong> {poll.names[i].join(", ")}
                {(poll.counts[i] ?? 0) > poll.names[i].length ? ` e mais ${(poll.counts[i] ?? 0) - poll.names[i].length}` : ""}
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
    </div>
  );
}
