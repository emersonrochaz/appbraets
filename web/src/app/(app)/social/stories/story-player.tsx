"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { MusicTag, useMusicPlayer } from "@/components/music";
import { Avatar } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { STORY_MUSIC_SECONDS } from "@/lib/music";
import type { Music, Role } from "@/lib/types";

export type PlayerItem = { id: string; url?: string; caption: string | null; created_at: string; music?: Music | null };

const DURATION = 5000;
const MUSIC_DURATION = STORY_MUSIC_SECONDS * 1000;
const MUTE_KEY = "braets.stories.mudo";
const noSubscribe = () => () => {};
const readMute = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Tela cheia dos stories e destaques: barrinhas de progresso, toque à esquerda/direita para
 * voltar/avançar, segurar para pausar. `footer` recebe a foto atual (ações do dono).
 */
export function StoryPlayer({
  items,
  startAt = 0,
  owner,
  title,
  paused: pausedFromOutside = false,
  onShow,
  onEnd,
  onStart,
  onClose,
  footer,
}: {
  items: PlayerItem[];
  startAt?: number;
  owner: { username: string; nickname: string; avatar_url: string | null; role: Role };
  title?: string;
  paused?: boolean;
  onShow?: (item: PlayerItem) => void;
  onEnd: () => void;
  /** Voltar estando na primeira foto (stories: ir para a pessoa anterior). */
  onStart?: () => void;
  onClose: () => void;
  footer?: (item: PlayerItem, index: number) => ReactNode;
}) {
  const [index, setIndex] = useState(Math.min(startAt, Math.max(items.length - 1, 0)));
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const [holding, setHolding] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // A lista pode encolher (apagou uma foto): o índice fica dentro dela.
  const cur = Math.max(0, Math.min(index, items.length - 1));
  const item = items[cur];
  const paused = pausedFromOutside || holding || !loaded;
  const duration = item?.music ? MUSIC_DURATION : DURATION;

  // Música do story: toca o trecho escolhido enquanto a foto está na tela. "Mudo" fica guardado no aparelho.
  const storedMute = useSyncExternalStore(noSubscribe, readMute, () => false);
  const [muteChoice, setMuteChoice] = useState<boolean | null>(null);
  const muted = muteChoice ?? storedMute;
  const { blocked, unlock } = useMusicPlayer(item?.music, { playing: !paused, muted, seconds: STORY_MUSIC_SECONDS });
  const toggleMute = () => {
    const next = !muted;
    setMuteChoice(next);
    try {
      localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    } catch {
      // Navegação privada: só não guarda.
    }
    if (!next) unlock();
  };

  const go = useCallback(
    (delta: number) => {
      const next = cur + delta;
      progressRef.current = 0;
      setProgress(0);
      if (next < 0) return onStart?.();
      if (next >= items.length) return onEnd();
      setIndex(next);
      setLoaded(false);
    },
    [cur, items.length, onEnd, onStart],
  );

  // Avisa quem está assistindo (marca como visto) a cada foto mostrada.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (item && shown.current !== item.id) {
      shown.current = item.id;
      onShow?.(item);
    }
  }, [item, onShow]);

  // Relógio da foto atual: anda só quando não está pausado; no fim, passa para a próxima.
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  }, [go]);
  useEffect(() => {
    if (paused || !item) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      progressRef.current = Math.min(1, progressRef.current + (now - last) / duration);
      last = now;
      setProgress(progressRef.current);
      if (progressRef.current >= 1) return goRef.current(1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, item, duration]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black text-white">
      <div className="relative flex h-full w-full max-w-[480px] flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <div className="flex gap-1 px-2 pt-2" aria-hidden>
          {items.map((it, i) => (
            <span key={it.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
              <span
                className="block h-full bg-white"
                style={{ width: `${i < cur ? 100 : i === cur ? Math.round(progress * 100) : 0}%` }}
              />
            </span>
          ))}
        </div>

        <header className="z-10 flex items-center gap-2.5 px-3 py-2.5">
          <Link href={`/social/perfil/${owner.username}`} className="flex min-w-0 items-center gap-2.5 text-white no-underline">
            <Avatar name={owner.nickname} url={owner.avatar_url} role={owner.role} size={32} />
            <span className="truncate font-bold">{title ?? owner.nickname}</span>
          </Link>
          <span className="shrink-0 text-sm text-white/70">{timeAgo(item.created_at)}</span>
          {item.music ? (
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Ligar o som" : "Tirar o som"}
              aria-pressed={muted}
              className="ml-auto flex size-11 items-center justify-center text-xl"
            >
              {muted ? "🔇" : "🔊"}
            </button>
          ) : null}
          <button type="button" onClick={onClose} aria-label="Fechar" className={`${item.music ? "" : "ml-auto "}flex size-11 items-center justify-center text-2xl`}>
            ✕
          </button>
        </header>

        <div
          className="relative flex min-h-0 flex-1 select-none items-center justify-center"
          onPointerDown={() => setHolding(true)}
          onPointerUp={() => setHolding(false)}
          onPointerCancel={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {item.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={item.id}
              src={item.url}
              alt={item.caption ?? `Story de ${owner.nickname}`}
              // A foto pode terminar de carregar antes da hidratação (cache, rede rápida): aí o onLoad
              // não chega e o story ficaria pausado em "Carregando…". O ref confere ao montar.
              ref={(el) => {
                if (el?.complete) setLoaded(true);
              }}
              onLoad={() => setLoaded(true)}
              onError={() => setLoaded(true)}
              draggable={false}
              className="max-h-full w-full object-contain"
            />
          ) : (
            <p className="px-6 text-center text-white/70">Não deu para carregar esta foto.</p>
          )}
          {!loaded && item.url ? <span className="absolute text-white/60">Carregando…</span> : null}
          {item.music ? (
            <span className="pointer-events-none absolute inset-x-4 top-3 z-[1] flex justify-center">
              <MusicTag music={item.music} />
            </span>
          ) : null}
          {item.caption ? (
            <p className="absolute inset-x-4 bottom-6 whitespace-pre-line break-words rounded-2xl bg-black/55 px-3 py-2 text-center">
              {item.caption}
            </p>
          ) : null}
          <button type="button" aria-label="Anterior" onClick={() => go(-1)} className="absolute inset-y-0 left-0 w-1/3" />
          <button type="button" aria-label="Próxima" onClick={() => go(1)} className="absolute inset-y-0 right-0 w-2/3" />
          {item.music && blocked && !muted ? (
            <button
              type="button"
              onClick={unlock}
              className="absolute left-1/2 top-16 z-[2] -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm font-bold"
            >
              🔊 Toque para ouvir a música
            </button>
          ) : null}
        </div>

        {footer ? <div className="flex items-center gap-2 px-3 py-3">{footer(item, cur)}</div> : null}
      </div>
    </div>
  );
}
