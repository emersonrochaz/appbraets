"use client";
import { useEffect, useId, useRef, useState } from "react";
import { claimPlayback, releasePlayback, useKeepLooping, useMediaBlob, useNearScreen, useSignedUrl } from "@/lib/chat-media";

export type StickerData = {
  id?: string;
  image: string;
  image_mime: string;
  animated?: boolean;
  audio?: string | null;
  audio_mime?: string | null;
  has_audio?: boolean;
  width?: number;
  height?: number;
  duration_ms?: number | null;
  audio_ms?: number | null;
  label?: string | null;
};

/**
 * Figurinha Bræts Stickers+ (RF-15): estática, animada, com som, animada com som. Fundo
 * transparente, sem balão. O som nunca toca sozinho: só ao tocar no alto-falante, e para quando
 * outra coisa começa a tocar ou a pessoa sai da conversa. Animada com som: o toque reinicia a
 * animação junto com o áudio.
 * Para arquivos locais (editor/prévia), passe `localImage`/`localAudio` (links blob:).
 */
export function StickerView({
  s,
  size = 160,
  localImage,
  localAudio,
  soundControl = true,
  className = "",
}: {
  s: StickerData;
  size?: number;
  localImage?: string | null;
  localAudio?: string | null;
  soundControl?: boolean;
  className?: string;
}) {
  const isVideo = s.image_mime.startsWith("video/");
  const box = useRef<HTMLSpanElement>(null);
  const near = useNearScreen(box);
  // Imagem parada: link assinado. Animação em vídeo e som: arquivo inteiro na memória, baixado
  // quando a figurinha chega perto da tela (anima sem travar e o som sai na hora do toque).
  const remoteImage = useSignedUrl("stickers", localImage || isVideo ? null : s.image);
  const videoBlob = useMediaBlob("stickers", localImage || !isVideo ? null : s.image, near);
  const audioBlob = useMediaBlob("stickers", localAudio || !soundControl ? null : (s.audio ?? null), near);
  const videoRemote = useSignedUrl("stickers", isVideo && !localImage && videoBlob === null ? s.image : null);
  // Link assinado só para tocar antes de baixar (ou se o download falhar).
  const audioRemote = useSignedUrl("stickers", localAudio || !soundControl || audioBlob ? null : (s.audio ?? null));
  const [pinnedAudio, setPinnedAudio] = useState<string | null>(null);
  const img = localImage ?? (isVideo ? (videoBlob ?? videoRemote) : remoteImage);
  const audioSrc = localAudio ?? pinnedAudio ?? audioBlob ?? (audioBlob === null ? audioRemote : null);
  const audioPlayable = audioSrc ?? audioRemote;
  const hasAudio = Boolean(s.has_audio || s.audio || localAudio);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const uid = useId();
  useKeepLooping(video, isVideo ? img : null);

  useEffect(() => {
    const a = audio.current;
    return () => {
      a?.pause();
      releasePlayback(uid);
    };
  }, [uid]);

  const stop = () => {
    audio.current?.pause();
    setPlaying(false);
  };

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const a = audio.current;
    if (!a || !audioPlayable) return;
    if (playing) {
      stop();
      releasePlayback(uid);
      return;
    }
    claimPlayback(uid, stop);
    if (!audioSrc) a.src = audioPlayable;
    setPinnedAudio(audioPlayable);
    a.currentTime = 0;
    if (video.current) {
      video.current.currentTime = 0;
      void video.current.play().catch(() => {});
    }
    void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const w = size;
  const h = s.width && s.height ? Math.round((size * s.height) / s.width) : size;
  return (
    <span ref={box} className={`relative inline-block select-none ${className}`} style={{ width: w, height: Math.min(h, size * 1.25) }}>
      {img ? (
        isVideo ? (
          <video
            ref={video}
            src={img}
            muted
            autoPlay
            playsInline
            preload="auto"
            disablePictureInPicture
            className="pointer-events-none size-full rounded-xl object-contain"
            aria-label="Figurinha animada"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={s.label ? `Figurinha: ${s.label}` : "Figurinha"} draggable={false} className="pointer-events-none size-full object-contain" />
        )
      ) : (
        <span className="block size-full animate-pulse rounded-2xl bg-uva/60" aria-label="Carregando figurinha" />
      )}
      {hasAudio && soundControl ? (
        <>
          <button
            type="button"
            onClick={toggle}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={playing ? "Parar o som da figurinha" : "Tocar o som da figurinha"}
            aria-pressed={playing}
            className={`absolute bottom-1 right-1 flex size-9 items-center justify-center rounded-full text-base shadow-lg ${playing ? "bg-roxo text-white" : "bg-noite/80 text-texto"}`}
          >
            {playing ? "⏹" : "🔊"}
          </button>
          {audioPlayable ? <audio ref={audio} src={audioSrc ?? undefined} preload="auto" onEnded={() => { setPlaying(false); releasePlayback(uid); }} /> : null}
        </>
      ) : null}
    </span>
  );
}
