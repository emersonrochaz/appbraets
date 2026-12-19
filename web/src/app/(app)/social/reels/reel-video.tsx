"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MusicTag, useMusicPlayer } from "@/components/music";
import { MUSIC_PREVIEW_SECONDS } from "@/lib/music";
import type { Post } from "@/lib/types";

const MUTE_KEY = "braets.reels.mudo";
const listeners = new Set<() => void>();
const readMute = () => {
  try {
    return localStorage.getItem(MUTE_KEY);
  } catch {
    return null;
  }
};

/**
 * Som dos reels, igual em todo o app e guardado no aparelho. No Feed começa mudo (como no
 * Instagram); na tela de reels começa com som. `null` = a pessoa ainda não escolheu.
 */
export function useReelsMute(defaultMuted: boolean): [boolean, (v: boolean) => void] {
  const stored = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readMute,
    () => null,
  );
  const set = (v: boolean) => {
    try {
      localStorage.setItem(MUTE_KEY, v ? "1" : "0");
    } catch {
      // Navegação privada: só não guarda.
    }
    listeners.forEach((l) => l());
  };
  return [stored === null ? defaultMuted : stored === "1", set];
}

/**
 * O vídeo de um reel com a música (se tiver). Toca só quando `active`.
 * O som original fica mudo quando o autor escolheu "tirar o som original".
 */
export function ReelVideo({
  post,
  active,
  muted,
  paused = false,
  fit = "cover",
  onBlocked,
}: {
  post: Post;
  active: boolean;
  muted: boolean;
  paused?: boolean;
  fit?: "cover" | "contain";
  onBlocked?: (blocked: boolean) => void;
}) {
  const media = post.media[0];
  const ref = useRef<HTMLVideoElement>(null);
  const playing = active && !paused;
  const duration = Math.min(MUSIC_PREVIEW_SECONDS, Math.max(1, Math.ceil(media?.duration ?? MUSIC_PREVIEW_SECONDS)));
  const { blocked } = useMusicPlayer(post.music, { playing, muted, seconds: duration });
  const [videoBlocked, setVideoBlocked] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = muted || !!post.video_muted;
    if (playing) {
      v.play().then(
        () => setVideoBlocked(false),
        () => {
          // Sem toque, o navegador só deixa tocar mudo: tenta mudo e avisa.
          if (!v.muted) {
            v.muted = true;
            void v.play().catch(() => {});
            setVideoBlocked(true);
          }
        },
      );
    } else {
      v.pause();
    }
  }, [playing, muted, post.video_muted, media?.url]);

  // Voltou a ficar ativo: recomeça junto com a música.
  useEffect(() => {
    if (active && ref.current) ref.current.currentTime = 0;
  }, [active]);

  useEffect(() => {
    onBlocked?.(!muted && (blocked || videoBlocked));
  }, [blocked, videoBlocked, muted, onBlocked]);

  if (!media) return null;
  return (
    <video
      ref={ref}
      src={media.url}
      poster={media.thumb}
      playsInline
      loop
      muted
      preload={active ? "auto" : "metadata"}
      aria-label={post.caption ? `Reel de ${post.author.nickname}: ${post.caption.slice(0, 80)}` : `Reel de ${post.author.nickname}`}
      className={`size-full bg-black ${fit === "cover" ? "object-cover" : "object-contain"}`}
    />
  );
}

/** Reel dentro do Feed: toca mudo quando aparece na tela; tocar abre a tela de reels. */
export function ReelInline({ post }: { post: Post }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [muted, setMuted] = useReelsMute(true);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((e) => setVisible(e.some((x) => x.intersectionRatio >= 0.6)), { threshold: [0, 0.6, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="relative aspect-[4/5] w-full overflow-hidden bg-black">
      <ReelVideo post={post} active={visible} muted={muted} />
      <Link href={`/social/reels?id=${post.id}`} aria-label="Abrir na tela de reels" className="absolute inset-0" />
      <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold text-white">🎬 Reel</span>
      {post.music ? (
        <span className="pointer-events-none absolute inset-x-3 bottom-3 flex">
          <MusicTag music={post.music} className="max-w-[80%]" />
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => setMuted(!muted)}
        aria-label={muted ? "Ligar o som" : "Tirar o som"}
        aria-pressed={muted}
        className="absolute bottom-3 right-3 flex size-10 items-center justify-center rounded-full bg-black/60 text-lg"
      >
        {muted ? "🔇" : "🔊"}
      </button>
    </div>
  );
}
