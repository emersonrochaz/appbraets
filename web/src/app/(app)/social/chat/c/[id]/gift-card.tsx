"use client";
import Link from "next/link";
import { useState } from "react";
import { GiftArt, RarityTag } from "@/components/gift-art";
import { Sheet } from "@/components/overlay";
import { dateTime } from "@/lib/format";
import { CATEGORY_LABEL, isRarity, RARITY_EFFECT, type GiftCardMeta } from "@/lib/gifts";
import type { ChatMessage } from "@/lib/chat";

/** Cartão de presente no chat: só mostra o recibo (compartilhar não cobra de novo). */
export function GiftBody({ m, mine }: { m: ChatMessage; mine: boolean }) {
  const [open, setOpen] = useState(false);
  const g = (m.metadata ?? {}) as Partial<GiftCardMeta>;
  const name = g.name ?? "Presente";
  const stop = { onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(), onClick: (e: React.SyntheticEvent) => e.stopPropagation() };
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={`flex w-60 max-w-full flex-col items-center gap-1.5 rounded-xl p-2 text-center ${mine ? "bg-black/20" : "bg-black/25"}`}
      >
        <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">🎁 Presente</span>
        <GiftArt src={g.thumb || g.image} emoji={g.emoji} name={name} rarity={g.rarity} size={120} />
        <strong className="leading-tight">{name}</strong>
        <RarityTag rarity={g.rarity} />
        <span className="text-xs opacity-85">
          {g.sender_nickname ?? "Alguém"} → {g.receiver_nickname ?? "alguém"}
        </span>
        {g.message ? <span className="line-clamp-3 break-words text-sm italic">“{g.message}”</span> : null}
        <span className="text-xs font-bold underline opacity-90">Ver detalhes</span>
      </button>
      <div {...stop}>
        <Sheet open={open} onClose={() => setOpen(false)} title={name}>
          <div className="mx-auto w-44">
            {open ? <GiftArt src={g.image || g.thumb} emoji={g.emoji} name={name} rarity={g.rarity} size="full" enter /> : null}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {g.category ? <span className="text-xs text-texto-2">{CATEGORY_LABEL[g.category as keyof typeof CATEGORY_LABEL] ?? ""}</span> : null}
            <RarityTag rarity={g.rarity} />
            {isRarity(g.rarity) ? <span className="text-xs text-texto-3">{RARITY_EFFECT[g.rarity]}</span> : null}
          </div>
          <p className="text-center text-sm text-texto-2">
            De <strong className="text-texto">{g.sender_nickname ?? "alguém"}</strong> para{" "}
            <strong className="text-texto">{g.receiver_nickname ?? "alguém"}</strong>
            {g.sent_at ? ` · ${dateTime(g.sent_at)}` : null}
          </p>
          {g.message ? <p className="rounded-xl bg-uva-clara p-3 text-center italic">“{g.message}”</p> : null}
          <p className="text-center text-xs text-texto-3">Este cartão é só o recibo: mostrar no chat não cobra pontos de novo.</p>
          <Link href="/social/presentes" className="text-center text-sm font-bold">
            Abrir a loja de presentes
          </Link>
        </Sheet>
      </div>
    </>
  );
}
