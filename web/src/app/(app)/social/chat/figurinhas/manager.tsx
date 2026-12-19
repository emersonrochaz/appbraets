"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, errorMessage, useToast } from "@/components/overlay";
import { StickerView } from "@/components/sticker-view";
import { Button, buttonClass } from "@/components/ui";
import { formatBytes } from "@/lib/chat-media";
import { CATEGORY_LABEL, type ChatLimits, type Sticker, type StickerCategory, type StickerLibrary, type StickerPack } from "@/lib/stickers";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { removeChatFiles } from "../actions";
import { invalidateLibrary } from "../c/[id]/expressions";

/** Organizar pacotes (RF-16): criar, renomear, ordenar, remover; staff cuida dos oficiais. */
export function PackManager({ initial, leader }: { initial: StickerLibrary; leader: boolean }) {
  const [lib, setLib] = useState(initial);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<StickerCategory>("USER");
  const [confirm, setConfirm] = useState<{ title: string; run: () => Promise<void> } | null>(null);
  const toast = useToast();
  const router = useRouter();

  const reload = async () => {
    invalidateLibrary();
    const { data } = await supabaseBrowser().rpc("sticker_library");
    if (data) setLib(data as StickerLibrary);
    router.refresh();
  };
  const call = async (fn: string, args: Record<string, unknown>, ok?: string) => {
    const { data, error } = await supabaseBrowser().rpc(fn, args);
    if (error) {
      toast(errorMessage(error), "erro");
      return false;
    }
    if (Array.isArray(data) && data.length) void removeChatFiles(data as string[]);
    if (ok) toast(ok);
    await reload();
    return true;
  };

  const mine = lib.packs.filter((p) => p.category === "USER");
  const official = lib.packs.filter((p) => p.category !== "USER");

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-2">
        <Link href="/social/chat/figurinhas/nova" className={buttonClass("primario", "md")}>
          ＋ Nova figurinha
        </Link>
        <Link href="/social/chat/figurinhas/importar" className={buttonClass("fantasma", "md")}>
          Importar do WhatsApp
        </Link>
      </div>

      <form
        className="flex flex-col gap-2 rounded-2xl bg-uva p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          if (await call("create_sticker_pack", { p_name: name.trim(), p_category: category }, "Pacote criado")) setName("");
        }}
      >
        <label className="text-sm text-texto-2" htmlFor="novo-pacote">Novo pacote</label>
        <div className="flex gap-2">
          <input
            id="novo-pacote"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 40))}
            placeholder="Nome do pacote"
            className="h-11 min-w-0 flex-1 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
          />
          <Button type="submit" size="md" disabled={!name.trim()}>
            Criar
          </Button>
        </div>
        {lib.can_manage_official ? (
          <select value={category} onChange={(e) => setCategory(e.target.value as StickerCategory)} aria-label="Tipo do pacote" className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto">
            {(Object.keys(CATEGORY_LABEL) as StickerCategory[]).map((c) => (
              <option key={c} value={c}>
                {c === "USER" ? "Meu pacote (só eu vejo)" : `${CATEGORY_LABEL[c]} (oficial, todos veem)`}
              </option>
            ))}
          </select>
        ) : null}
      </form>

      <Section title="Meus pacotes" empty="Você ainda não tem pacotes. Crie um acima ou faça uma figurinha.">
        {mine.map((p, i) => (
          <PackCard key={p.id} p={p} first={i === 0} last={i === mine.length - 1} limits={lib.limits} call={call} onConfirm={setConfirm} />
        ))}
      </Section>

      {lib.favorites.length ? (
        <Section title="Favoritas">
          <div className="grid grid-cols-4 gap-2 rounded-2xl bg-uva p-3">
            {lib.favorites.map((s) => (
              <div key={s.id} className="relative flex flex-col items-center gap-1">
                <StickerView s={s} size={70} />
                <button type="button" onClick={() => void call("toggle_sticker_favorite", { p_id: s.id }, "Tirada das favoritas")} className="text-[11px] text-texto-3 underline">
                  desfavoritar
                </button>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {lib.can_manage_official ? (
        <Section title="Pacotes oficiais (staff)" empty="Nenhum pacote oficial ainda. Crie um acima escolhendo Oficiais Bræts, Sunday City ou Memes.">
          {official.map((p, i) => (
            <PackCard
              key={p.id}
              p={p}
              first={i === 0 || official[i - 1].category !== p.category}
              last={i === official.length - 1 || official[i + 1].category !== p.category}
              limits={lib.limits}
              call={call}
              onConfirm={setConfirm}
            />
          ))}
        </Section>
      ) : null}

      {leader ? <LimitsForm limits={lib.limits} onSaved={reload} /> : null}

      <Confirm
        open={confirm !== null}
        title="Remover"
        message={confirm?.title ?? ""}
        confirmLabel="Remover"
        destructive
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          const c = confirm;
          setConfirm(null);
          await c?.run();
        }}
      />
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-xl">{title}</h2>
      {has ? children : empty ? <p className="text-sm text-texto-2">{empty}</p> : null}
    </section>
  );
}

function PackCard({
  p,
  first,
  last,
  limits,
  call,
  onConfirm,
}: {
  p: StickerPack;
  first: boolean;
  last: boolean;
  limits: ChatLimits;
  call: (fn: string, args: Record<string, unknown>, ok?: string) => Promise<boolean>;
  onConfirm: (c: { title: string; run: () => Promise<void> }) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-uva p-4">
      <header className="flex items-center gap-2">
        {renaming !== null ? (
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await call("rename_sticker_pack", { p_pack: p.id, p_name: renaming }, "Pacote renomeado")) setRenaming(null);
            }}
          >
            <input
              autoFocus
              value={renaming}
              onChange={(e) => setRenaming(e.target.value.slice(0, 40))}
              aria-label="Novo nome"
              className="h-10 min-w-0 flex-1 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto focus:border-lilas focus:outline-none"
            />
            <Button type="submit" size="md">OK</Button>
          </form>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate">{p.name}</strong>
            <span className="text-xs text-texto-3">
              {p.category !== "USER" ? `${CATEGORY_LABEL[p.category]} · ` : ""}
              {p.stickers.length}/{limits.pack_max_stickers} figurinhas · {formatBytes(p.size)} de {limits.pack_max_mb} MB
            </span>
          </div>
        )}
        <button type="button" disabled={first} onClick={() => void call("move_sticker_pack", { p_pack: p.id, p_dir: -1 })} aria-label="Subir pacote" className="flex size-9 items-center justify-center rounded-full bg-uva-clara disabled:opacity-30">
          ↑
        </button>
        <button type="button" disabled={last} onClick={() => void call("move_sticker_pack", { p_pack: p.id, p_dir: 1 })} aria-label="Descer pacote" className="flex size-9 items-center justify-center rounded-full bg-uva-clara disabled:opacity-30">
          ↓
        </button>
      </header>
      {p.stickers.length ? (
        <div className="grid grid-cols-3 gap-2">
          {p.stickers.map((s, i) => (
            <StickerTile key={s.id} s={s} first={i === 0} last={i === p.stickers.length - 1} call={call} onConfirm={onConfirm} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-texto-3">Pacote vazio.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href={`/social/chat/figurinhas/nova?pack=${p.id}`} className={buttonClass("primario", "md")}>
          ＋ Figurinha
        </Link>
        <Button size="md" variant="fantasma" onClick={() => setRenaming(p.name)}>
          Renomear
        </Button>
        <Button
          size="md"
          variant="fantasma"
          className="text-coral"
          onClick={() =>
            onConfirm({
              title: `Remover o pacote “${p.name}”? As figurinhas já enviadas nas conversas continuam aparecendo.`,
              run: async () => {
                await call("remove_sticker_pack", { p_pack: p.id }, "Pacote removido");
              },
            })
          }
        >
          Remover pacote
        </Button>
      </div>
    </article>
  );
}

function StickerTile({
  s,
  first,
  last,
  call,
  onConfirm,
}: {
  s: Sticker;
  first: boolean;
  last: boolean;
  call: (fn: string, args: Record<string, unknown>, ok?: string) => Promise<boolean>;
  onConfirm: (c: { title: string; run: () => Promise<void> }) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-uva-clara/50 p-1.5">
      <StickerView s={s} size={84} />
      <span className="text-[11px] text-texto-3">
        {s.animated ? "animada" : "estática"}
        {s.has_audio ? " · com som" : ""}
      </span>
      <div className="flex gap-1">
        <button type="button" disabled={first} onClick={() => void call("move_sticker", { p_id: s.id, p_dir: -1 })} aria-label="Mover para trás" className="flex size-8 items-center justify-center rounded-full bg-uva disabled:opacity-30">
          ←
        </button>
        <button
          type="button"
          onClick={() =>
            onConfirm({
              title: "Remover esta figurinha do pacote?",
              run: async () => {
                await call("remove_sticker", { p_id: s.id }, "Figurinha removida");
              },
            })
          }
          aria-label="Remover figurinha"
          className="flex size-8 items-center justify-center rounded-full bg-uva text-coral"
        >
          ✕
        </button>
        <button type="button" disabled={last} onClick={() => void call("move_sticker", { p_id: s.id, p_dir: 1 })} aria-label="Mover para frente" className="flex size-8 items-center justify-center rounded-full bg-uva disabled:opacity-30">
          →
        </button>
      </div>
    </div>
  );
}

const LIMIT_FIELDS: { key: keyof ChatLimits; label: string }[] = [
  { key: "sticker_side", label: "Lado da figurinha (px)" },
  { key: "sticker_max_kb", label: "Imagem/animação da figurinha (KB)" },
  { key: "sticker_audio_max_kb", label: "Som da figurinha (KB)" },
  { key: "sticker_max_seconds", label: "Som e animação (segundos)" },
  { key: "pack_max_mb", label: "Tamanho do pacote (MB)" },
  { key: "pack_max_stickers", label: "Figurinhas por pacote" },
  { key: "media_max_mb", label: "Arquivo no chat (MB)" },
  { key: "voice_max_seconds", label: "Mensagem de voz (segundos)" },
  { key: "media_retention_days", label: "Fotos, vídeos e arquivos ficam por (dias)" },
];

/** Limites configuráveis (RF-18): só a Liderança. */
function LimitsForm({ limits, onSaved }: { limits: ChatLimits; onSaved: () => Promise<void> }) {
  const [v, setV] = useState(limits);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-uva p-4">
      <h2 className="font-display text-xl">Limites do chat (Liderança)</h2>
      <p className="text-sm text-texto-2">
        Valem para todo mundo. Mais espaço gasta mais armazenamento do Supabase. Fotos, vídeos e arquivos mais velhos que o prazo saem do servidor (as figurinhas ficam).
      </p>
      <div className="grid grid-cols-1 gap-2">
        {LIMIT_FIELDS.map((f) => (
          <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
            <span>{f.label}</span>
            <input
              type="number"
              inputMode="numeric"
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: Number(e.target.value) })}
              className="h-10 w-24 rounded-xl border border-borda bg-uva-clara px-2 text-right text-[16px] text-texto"
            />
          </label>
        ))}
      </div>
      <Button
        size="md"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const { error } = await supabaseBrowser().rpc("set_chat_limits", { p: v });
          setBusy(false);
          if (error) return toast(errorMessage(error), "erro");
          toast("Limites salvos");
          await onSaved();
        }}
      >
        Salvar limites
      </Button>
    </section>
  );
}
