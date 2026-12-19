"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmojiPicker } from "@/components/emoji-picker";
import { errorMessage, useToast } from "@/components/overlay";
import { StickerView } from "@/components/sticker-view";
import { Spinner } from "@/components/ui";
import { useSignedUrl } from "@/lib/chat-media";
import { CATEGORY_LABEL, type Sticker, type StickerLibrary } from "@/lib/stickers";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type RecentGif = { path: string; mime: string; width: number | null; height: number | null };

type Tab = "emoji" | "gif" | "sticker";
/** Busca sem acento e sem maiúscula ("familia" acha "Família"). */
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/æ/gi, "ae").toLowerCase();

type StickerTab = "recentes" | "favoritas" | "sonoras" | "animadas" | "OFFICIAL" | "SUNDAY_CITY" | "MEMES" | "USER";

const STICKER_TABS: { id: StickerTab; label: string }[] = [
  { id: "recentes", label: "🕘 Recentes" },
  { id: "favoritas", label: "⭐ Favoritas" },
  { id: "sonoras", label: "🔊 Sonoras" },
  { id: "animadas", label: "✨ Animadas" },
  { id: "OFFICIAL", label: CATEGORY_LABEL.OFFICIAL },
  { id: "SUNDAY_CITY", label: CATEGORY_LABEL.SUNDAY_CITY },
  { id: "MEMES", label: CATEGORY_LABEL.MEMES },
  { id: "USER", label: CATEGORY_LABEL.USER },
];

let libraryCache: StickerLibrary | null = null;

export async function loadLibrary(force = false): Promise<StickerLibrary | null> {
  if (libraryCache && !force) return libraryCache;
  const { data, error } = await supabaseBrowser().rpc("sticker_library");
  if (error || !data) return libraryCache;
  libraryCache = data as StickerLibrary;
  return libraryCache;
}

export function invalidateLibrary() {
  libraryCache = null;
}

/**
 * Painel de expressões (RF-12, RF-16): emojis (recentes e busca), GIFs (os que você já mandou
 * + escolher do aparelho; sem serviço externo pago) e figurinhas com as abas da biblioteca.
 */
export function ExpressionPanel({
  conversationId,
  onEmoji,
  onSticker,
  onGif,
  onGifFile,
}: {
  conversationId: string;
  onEmoji: (e: string) => void;
  onSticker: (s: Sticker) => void;
  onGif: (g: RecentGif) => void;
  onGifFile: (f: File) => void;
}) {
  const [tab, setTab] = useState<Tab>(() => {
    try {
      return (localStorage.getItem("braets:painel") as Tab) || "emoji";
    } catch {
      return "emoji";
    }
  });
  const choose = (t: Tab) => {
    setTab(t);
    try {
      localStorage.setItem("braets:painel", t);
    } catch {}
  };
  return (
    <div className="relative flex h-[320px] flex-col rounded-2xl bg-uva">
      <div className="min-h-0 flex-1 overflow-hidden p-2">
        {tab === "emoji" ? <EmojiPicker onPick={onEmoji} className="h-full" /> : null}
        {tab === "gif" ? <GifTab onGif={onGif} onGifFile={onGifFile} /> : null}
        {tab === "sticker" ? <StickerTabView conversationId={conversationId} onSticker={onSticker} /> : null}
      </div>
      <nav aria-label="Tipo" className="flex shrink-0 justify-center gap-1 border-t border-uva-clara p-1">
        {(
          [
            ["emoji", "😊 Emojis"],
            ["gif", "GIF"],
            ["sticker", "🃏 Figurinhas"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => choose(id)}
            className={`h-9 rounded-full px-4 text-sm font-bold ${tab === id ? "bg-roxo text-white" : "text-texto-2"}`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function GifTab({ onGif, onGifFile }: { onGif: (g: RecentGif) => void; onGifFile: (f: File) => void }) {
  const [gifs, setGifs] = useState<RecentGif[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let alive = true;
    void supabaseBrowser()
      .rpc("my_recent_gifs")
      .then(({ data }) => alive && setGifs((data ?? []) as RecentGif[]));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="flex h-full flex-col gap-2">
      <button type="button" onClick={() => input.current?.click()} className="h-10 shrink-0 rounded-xl bg-uva-clara text-sm font-bold">
        ＋ Escolher GIF do aparelho
      </button>
      <input
        ref={input}
        type="file"
        accept="image/gif,video/mp4,video/webm"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onGifFile(f);
        }}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {gifs === null ? (
          <span className="flex justify-center py-6 text-texto-2"><Spinner /></span>
        ) : gifs.length === 0 ? (
          <p className="p-2 text-center text-sm text-texto-3">
            Os GIFs que você mandar ficam aqui para reenviar com um toque. Salve GIFs no celular (ou vídeos curtos) e escolha acima.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {gifs.map((g) => (
              <GifThumb key={g.path} g={g} onClick={() => onGif(g)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function GifThumb({ g, onClick }: { g: RecentGif; onClick: () => void }) {
  const url = useSignedUrl("chat", g.path);
  return (
    <button type="button" onClick={onClick} aria-label="Enviar este GIF" className="aspect-square overflow-hidden rounded-lg bg-uva-clara">
      {url ? (
        g.mime.startsWith("video/") ? (
          <video src={url} muted loop autoPlay playsInline className="size-full object-cover" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-full object-cover" />
        )
      ) : null}
    </button>
  );
}

function StickerTabView({ conversationId, onSticker }: { conversationId: string; onSticker: (s: Sticker) => void }) {
  const [lib, setLib] = useState<StickerLibrary | null>(libraryCache);
  const [tab, setTab] = useState<StickerTab>("recentes");
  const [q, setQ] = useState("");
  const [peek, setPeek] = useState<Sticker | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const toast = useToast();
  useEffect(() => {
    let alive = true;
    void loadLibrary(true).then((l) => {
      if (!alive) return;
      setLib(l);
      setFailed(!l);
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const all = useMemo(() => {
    if (!lib) return [];
    const map = new Map<string, Sticker>();
    for (const p of lib.packs) for (const s of p.stickers) map.set(s.id, s);
    for (const s of [...lib.favorites, ...lib.recents]) map.set(s.id, s);
    return [...map.values()];
  }, [lib]);

  const favIds = useMemo(() => new Set(lib?.favorites.map((s) => s.id) ?? []), [lib]);

  const sections = useMemo(() => {
    if (!lib) return [];
    const term = q.trim().toLowerCase();
    if (term) {
      const packNames = new Map(lib.packs.map((p) => [p.id, fold(p.name)]));
      return [{ title: "Resultado", items: all.filter((s) => (s.emojis ?? "").includes(term) || fold(s.label ?? "").includes(fold(term)) || (packNames.get(s.pack_id) ?? "").includes(fold(term))) }];
    }
    switch (tab) {
      case "recentes":
        return [{ title: "", items: lib.recents }];
      case "favoritas":
        return [{ title: "", items: lib.favorites }];
      case "sonoras":
        return [{ title: "", items: all.filter((s) => s.has_audio) }];
      case "animadas":
        return [{ title: "", items: all.filter((s) => s.animated) }];
      default:
        return lib.packs.filter((p) => p.category === tab).map((p) => ({ title: p.name, items: p.stickers }));
    }
  }, [lib, tab, q, all]);

  const toggleFav = async (s: Sticker) => {
    const { error } = await supabaseBrowser().rpc("toggle_sticker_favorite", { p_id: s.id });
    if (error) return toast(errorMessage(error), "erro");
    setLib(await loadLibrary(true));
  };

  if (!lib && failed) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-texto-2">
        <p>Não deu para carregar as figurinhas. Confira a internet.</p>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((a) => a + 1);
          }}
          className="h-9 rounded-full bg-uva-clara px-4 font-bold text-texto"
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!lib) return <span className="flex justify-center py-10 text-texto-2"><Spinner /></span>;
  const empty = sections.every((s) => !s.items.length);
  return (
    <div className="flex h-full flex-col gap-1.5">
      <div className="flex shrink-0 gap-1.5">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por emoji ou pacote"
          aria-label="Buscar figurinha"
          className="h-9 min-w-0 flex-1 rounded-full border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
        />
        <Link
          href={`/social/chat/figurinhas/nova?conv=${conversationId}`}
          className="flex h-9 shrink-0 items-center rounded-full bg-roxo px-3 text-sm font-bold text-white no-underline"
        >
          ＋ Criar
        </Link>
        <Link href="/social/chat/figurinhas" aria-label="Gerenciar pacotes" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-uva-clara text-texto no-underline">
          ⚙︎
        </Link>
      </div>
      {!q ? (
        <nav aria-label="Abas de figurinhas" className="-mx-2 flex shrink-0 gap-1 overflow-x-auto px-2 [scrollbar-width:none]">
          {STICKER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`h-8 shrink-0 rounded-full px-3 text-xs font-bold ${tab === t.id ? "bg-lilas text-tinta" : "bg-uva-clara text-texto-2"}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          <p className="p-3 text-center text-sm text-texto-3">
            {tab === "USER" && !q ? (
              <>
                Você ainda não tem pacotes. <Link href={`/social/chat/figurinhas/nova?conv=${conversationId}`}>Crie uma figurinha</Link> com foto, GIF ou vídeo, e com som se quiser.
              </>
            ) : tab === "favoritas" && !q ? (
              "Segure uma figurinha (aqui ou numa conversa) para favoritar."
            ) : tab === "recentes" && !q ? (
              "As figurinhas que você mandar aparecem aqui."
            ) : (
              "Nenhuma figurinha aqui ainda."
            )}
          </p>
        ) : (
          sections.map((sec, i) =>
            sec.items.length ? (
              <section key={`${sec.title}-${i}`} className="mb-2">
                {sec.title ? <h3 className="px-1 pb-1 text-xs font-bold text-texto-3">{sec.title}</h3> : null}
                <div className="grid grid-cols-4 gap-1">
                  {sec.items.map((s) => (
                    <StickerCell key={s.id} s={s} onSend={() => onSticker(s)} onPeek={() => setPeek(s)} />
                  ))}
                </div>
              </section>
            ) : null,
          )
        )}
      </div>
      {peek ? (
        <div role="dialog" aria-label="Prévia da figurinha" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-noite/95 p-4">
          <StickerView s={peek} size={180} />
          <div className="flex gap-2">
            <button type="button" onClick={() => void toggleFav(peek)} className="h-10 rounded-full bg-uva-clara px-4 text-sm font-bold">
              {favIds.has(peek.id) ? "★ Tirar das favoritas" : "☆ Favoritar"}
            </button>
            <button
              type="button"
              onClick={() => {
                onSticker(peek);
                setPeek(null);
              }}
              className="h-10 rounded-full bg-roxo px-4 text-sm font-bold text-white"
            >
              Enviar
            </button>
          </div>
          <button type="button" onClick={() => setPeek(null)} className="text-sm text-texto-2 underline">
            Fechar
          </button>
        </div>
      ) : null}
    </div>
  );
}

function StickerCell({ s, onSend, onPeek }: { s: Sticker; onSend: () => void; onPeek: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const long = useRef(false);
  return (
    <button
      type="button"
      onPointerDown={() => {
        long.current = false;
        timer.current = setTimeout(() => {
          long.current = true;
          onPeek();
        }, 450);
      }}
      onPointerUp={() => timer.current && clearTimeout(timer.current)}
      onPointerLeave={() => timer.current && clearTimeout(timer.current)}
      onContextMenu={(e) => {
        e.preventDefault();
        onPeek();
      }}
      onClick={() => !long.current && onSend()}
      aria-label={`Enviar figurinha${s.has_audio ? " sonora" : ""}${s.label ? ` ${s.label}` : s.emojis ? ` ${s.emojis}` : ""}. Segure para ver.`}
      style={{ WebkitTouchCallout: "none" }}
      className="relative flex aspect-square items-center justify-center rounded-lg p-1 hover:bg-uva-clara"
    >
      <StickerView s={s} size={72} soundControl={false} />
      {s.has_audio ? <span className="absolute bottom-0.5 right-0.5 text-xs" aria-hidden>🔊</span> : null}
    </button>
  );
}
