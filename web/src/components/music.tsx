"use client";
import { useEffect, useRef, useState } from "react";
import { searchMusic } from "@/app/(app)/social/music-actions";
import { Sheet } from "@/components/overlay";
import { Button, inputClass, Spinner } from "@/components/ui";
import { formatDuration } from "@/lib/chat-media";
import { MUSIC_PREVIEW_SECONDS, toMusic, type MusicResult } from "@/lib/music";
import type { Music } from "@/lib/types";

// Áudios montados agora; "querendo tocar" = deveriam estar tocando mas o navegador barrou.
const live = new Set<HTMLAudioElement>();
const wanting = new WeakSet<HTMLAudioElement>();

/**
 * Libera o som dentro de um toque (iPhone): tenta tocar de novo os áudios e o vídeo ativo
 * que o navegador barrou. Chame direto no onClick.
 */
export function unlockMedia(video?: HTMLVideoElement | null) {
  for (const a of live) {
    if (!wanting.has(a)) continue;
    a.muted = false;
    void a.play().catch(() => {});
  }
  if (video) {
    video.muted = false;
    void video.play().catch(() => {});
  }
}

/**
 * Toca o trecho da música (prévia de 30 s) em volta, a partir de `start`, por `seconds`.
 * `blocked` = o navegador não deixou tocar com som sem um toque (iPhone): mostre "Toque para ouvir".
 */
export function useMusicPlayer(music: Music | null | undefined, { playing, muted = false, seconds }: { playing: boolean; muted?: boolean; seconds: number }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  const preview = music?.preview ?? null;
  const start = music?.start ?? 0;

  useEffect(() => {
    if (!preview) return;
    const a = new Audio(preview);
    a.preload = "auto";
    audio.current = a;
    live.add(a);
    const restart = () => {
      a.currentTime = start;
    };
    const onTime = () => {
      if (a.currentTime >= Math.min(start + seconds, MUSIC_PREVIEW_SECONDS - 0.2)) restart();
    };
    const onEnded = () => {
      restart();
      void a.play().catch(() => {});
    };
    a.addEventListener("loadedmetadata", restart, { once: true });
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnded);
    return () => {
      a.pause();
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnded);
      a.src = "";
      live.delete(a);
      audio.current = null;
    };
  }, [preview, start, seconds]);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    a.muted = muted;
    if (playing && !muted) {
      if (a.readyState >= 1 && (a.currentTime < start || a.currentTime > start + seconds)) a.currentTime = start;
      wanting.add(a);
      a.play().then(
        () => setBlocked(false),
        () => setBlocked(true),
      );
    } else {
      wanting.delete(a);
      a.pause();
    }
  }, [playing, muted, start, seconds, preview]);

  /** Recomeça o trecho do início (ex.: foto nova do story). */
  const rewind = () => {
    if (audio.current) audio.current.currentTime = start;
  };
  /** Tenta tocar de novo dentro de um toque (libera o som no iPhone). */
  const unlock = () => {
    const a = audio.current;
    if (!a) return;
    a.muted = false;
    wanting.add(a);
    void a.play().then(() => setBlocked(false), () => setBlocked(true));
  };
  return { blocked, rewind, unlock };
}

/** Etiqueta da música (capa, nome e artista), como o adesivo dos stories. */
export function MusicTag({ music, className = "" }: { music: Music; className?: string }) {
  return (
    <span className={`flex max-w-full items-center gap-2 rounded-full bg-black/55 py-1 pl-1 pr-3 text-sm text-white backdrop-blur ${className}`}>
      {music.cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={music.cover} alt="" className="size-7 shrink-0 rounded-full object-cover" />
      ) : (
        <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-roxo">♪</span>
      )}
      <span className="min-w-0 truncate">
        <span aria-hidden>♪ </span>
        <strong>{music.title}</strong>
        {music.artist ? <span className="text-white/80"> · {music.artist}</span> : null}
      </span>
    </span>
  );
}

/**
 * Escolher música: busca no catálogo do iTunes, ouvir a prévia, escolher onde o trecho começa.
 * `seconds` = duração do trecho (story: 15 s; reel: o vídeo inteiro, até 30 s, depois repete).
 */
export function MusicPicker({ value, onChange, seconds, disabled }: { value: Music | null; onChange: (m: Music | null) => void; seconds: number; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {value ? (
        <div className="flex items-center gap-2 rounded-xl bg-uva p-2">
          {value.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.cover} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
          ) : (
            <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-roxo text-xl">♪</span>
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate">{value.title}</strong>
            <span className="truncate text-sm text-texto-2">
              {value.artist ? `${value.artist} · ` : ""}a partir de {formatDuration(value.start ?? 0)}
            </span>
          </span>
          <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="min-h-11 rounded-full bg-uva-clara px-3 text-sm font-bold">
            Trocar
          </button>
          <button type="button" disabled={disabled} onClick={() => onChange(null)} aria-label="Tirar a música" className="flex size-11 items-center justify-center text-texto-2">
            ✕
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-uva px-3 font-bold"
        >
          <span aria-hidden>🎵</span> Adicionar música
        </button>
      )}
      {open ? (
        <MusicSheet
          initial={value}
          seconds={seconds}
          onClose={() => setOpen(false)}
          onPick={(m) => {
            onChange(m);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function MusicSheet({ initial, seconds, onClose, onPick }: { initial: Music | null; seconds: number; onClose: () => void; onPick: (m: Music) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<MusicResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<MusicResult | null>(initial ? { ...initial } : null);
  const [start, setStart] = useState(initial?.start ?? 0);
  const [listening, setListening] = useState<string | null>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let alive = true;
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await searchMusic(term);
      if (!alive) return;
      setLoading(false);
      if (r.ok) {
        setResults(r.results);
        setError(null);
      } else setError(r.error);
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const span = Math.min(seconds, MUSIC_PREVIEW_SECONDS);
  const maxStart = Math.max(0, MUSIC_PREVIEW_SECONDS - span);
  // Prévia na lista (toca do começo) e, depois de escolher, o trecho escolhido em volta.
  const listItem = results?.find((r) => r.track_id === listening) ?? null;
  useMusicPlayer(picked ? { ...picked, start } : listItem, { playing: !!picked || !!listItem, seconds: picked ? span : MUSIC_PREVIEW_SECONDS });

  return (
    <Sheet open onClose={onClose} title={picked ? "Escolha o trecho" : "Adicionar música"}>
      {picked ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            {picked.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picked.cover} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
            ) : null}
            <span className="flex min-w-0 flex-col">
              <strong className="line-clamp-2">{picked.title}</strong>
              {picked.artist ? <span className="truncate text-texto-2">{picked.artist}</span> : null}
              <span className="text-sm text-texto-3">Tocando o trecho escolhido…</span>
            </span>
          </div>
          {maxStart > 0 ? (
            <label className="flex flex-col gap-2">
              <span className="flex justify-between text-sm font-bold">
                <span>Começa em {formatDuration(start)}</span>
                <span className="text-texto-3">até {formatDuration(start + span)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={maxStart}
                step={0.5}
                value={start}
                onChange={(e) => setStart(Number(e.target.value))}
                className="w-full accent-roxo"
                aria-label="Onde o trecho começa"
              />
              <span className="text-xs text-texto-3">A prévia oficial tem 30 segundos; o trecho usa {span} s dela.</span>
            </label>
          ) : null}
          <Button onClick={() => onPick(toMusic(picked, start))}>Usar esta música</Button>
          <Button variant="fantasma" onClick={() => setPicked(null)}>
            Escolher outra
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nome da música ou artista"
            className={inputClass}
            autoComplete="off"
            enterKeyHint="search"
            autoFocus
          />
          {loading ? (
            <span className="flex justify-center py-4 text-texto-2">
              <Spinner />
            </span>
          ) : error ? (
            <p className="text-sm text-coral">{error}</p>
          ) : results && q.trim().length >= 2 ? (
            results.length ? (
              <ul className="flex max-h-[50vh] flex-col overflow-y-auto">
                {results.map((r) => (
                  <li key={r.track_id} className="flex items-center gap-3 border-b border-uva-clara py-2">
                    <button
                      type="button"
                      onClick={() => setListening((x) => (x === r.track_id ? null : r.track_id))}
                      aria-label={listening === r.track_id ? `Parar ${r.title}` : `Ouvir ${r.title}`}
                      className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-uva-clara"
                    >
                      {r.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.cover} alt="" loading="lazy" className="size-full object-cover" />
                      ) : null}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-lg text-white">
                        {listening === r.track_id ? "❚❚" : "▶"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setListening(null);
                        setStart(0);
                        setPicked(r);
                      }}
                      className="flex min-w-0 flex-1 flex-col text-left"
                    >
                      <strong className="truncate">
                        {r.title}
                        {r.explicit ? <span className="ml-1 rounded bg-uva-clara px-1 text-[10px] text-texto-2">E</span> : null}
                      </strong>
                      <span className="truncate text-sm text-texto-2">{r.artist}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-texto-2">Nenhuma música encontrada.</p>
            )
          ) : (
            <p className="text-sm text-texto-3">
              Prévias oficiais de 30 s do catálogo do iTunes/Apple Music. Toque na capa para ouvir e no nome para escolher.
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}

