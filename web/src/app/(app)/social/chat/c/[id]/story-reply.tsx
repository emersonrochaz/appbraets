"use client";
import { useState } from "react";
import { RichText } from "./bubble";
import { useSignedUrl } from "@/lib/chat-media";
import type { ChatMessage } from "@/lib/chat";

type StoryReplyMeta = { story_id?: string; owner_id?: string; path?: string; expires_at?: string; emoji?: string; owner_nickname?: string };

/** Reação ou resposta a um story (0025): miniatura do story enquanto ele estiver no ar + o emoji ou o texto. */
export function StoryReplyBody({ m, mine }: { m: ChatMessage; mine: boolean }) {
  const meta = (m.metadata ?? {}) as StoryReplyMeta;
  // Hora de quando a mensagem apareceu na tela (o story some 24 h depois de postado).
  const [now] = useState(() => Date.now());
  const alive = !!meta.expires_at && new Date(meta.expires_at).getTime() > now;
  const url = useSignedUrl("stories", alive ? meta.path : null);
  const owner = mine ? (meta.owner_nickname ?? "alguém") : null;
  const label = meta.emoji
    ? mine ? `Você reagiu ao story de ${owner}` : "Reagiu ao seu story"
    : mine ? `Você respondeu ao story de ${owner}` : "Respondeu ao seu story";
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold opacity-80">{label}</span>
      <span className={`flex h-36 w-20 items-center justify-center overflow-hidden rounded-lg border-l-4 ${mine ? "border-white/70 bg-black/20" : "border-lilas bg-black/25"}`}>
        {alive && url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Story" className="size-full object-cover" />
        ) : (
          <span className="px-1 text-center text-[11px] opacity-75">{alive ? "…" : "Story não está mais disponível"}</span>
        )}
      </span>
      {meta.emoji ? (
        <span className="text-4xl leading-none">{meta.emoji}</span>
      ) : m.content ? (
        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          <RichText text={m.content} />
        </p>
      ) : null}
    </div>
  );
}
