"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useToast } from "@/components/overlay";
import { StickerView, type StickerData } from "@/components/sticker-view";
import {
  claimPlayback,
  downloadFile,
  formatBytes,
  formatDuration,
  releasePlayback,
  useKeepLooping,
  useMediaBlob,
  useNearScreen,
  useSignedUrl,
} from "@/lib/chat-media";
import type { ChatMessage } from "@/lib/chat";

export type Meta = {
  files?: string[];
  local_urls?: string[];
  mime?: string;
  size?: number;
  width?: number;
  height?: number;
  duration?: number;
  waveform?: number[];
  name?: string;
  expired?: boolean;
};

export const metaOf = (m: ChatMessage) => (m.metadata ?? {}) as Meta;

/** Tamanho da prévia: cabe em 260×320 mantendo a proporção. */
function box(meta: Meta, maxW = 260, maxH = 320) {
  const w = meta.width || 4;
  const h = meta.height || 3;
  const s = Math.min(maxW / w, maxH / h, 1.6);
  return {
    width: Math.max(120, Math.round(w * s)),
    height: Math.max(90, Math.round(h * s)),
  };
}

function Progress({
  value,
  onCancel,
}: {
  value: number | undefined;
  onCancel?: () => void;
}) {
  if (value === undefined) return null;
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-noite/40">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onCancel?.();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={`Enviando ${Math.round(value * 100)}%. Cancelar`}
        className="relative flex size-12 items-center justify-center rounded-full bg-noite/70 text-white"
      >
        <svg aria-hidden width="44" height="44" className="absolute -rotate-90">
          <circle
            cx="22"
            cy="22"
            r={r}
            stroke="rgba(255,255,255,.25)"
            strokeWidth="3"
            fill="none"
          />
          <circle
            cx="22"
            cy="22"
            r={r}
            stroke="#2CD3C4"
            strokeWidth="3"
            fill="none"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - value)}
          />
        </svg>
        ✕
      </button>
    </span>
  );
}

/** Conteúdo de mídia dentro do balão. */
export function MediaBody({
  m,
  progress,
  onOpen,
  onCancel,
}: {
  m: ChatMessage;
  progress?: number;
  onOpen: (m: ChatMessage) => void;
  onCancel?: (m: ChatMessage) => void;
}) {
  const meta = metaOf(m);
  if (meta.expired) {
    return (
      <p className="px-1 py-1 text-sm italic text-texto-3">
        📦 Esta mídia expirou e saiu do servidor.
      </p>
    );
  }
  switch (m.kind) {
    case "IMAGE":
    case "VIDEO":
    case "GIF":
      return (
        <Visual
          m={m}
          meta={meta}
          progress={progress}
          onOpen={onOpen}
          onCancel={onCancel}
        />
      );
    case "FILE":
      return (
        <FileCard m={m} meta={meta} progress={progress} onCancel={onCancel} />
      );
    case "VOICE":
      return (
        <VoicePlayer
          m={m}
          meta={meta}
          progress={progress}
          onCancel={onCancel}
        />
      );
    default:
      return null;
  }
}

function Visual({
  m,
  meta,
  progress,
  onOpen,
  onCancel,
}: {
  m: ChatMessage;
  meta: Meta;
  progress?: number;
  onOpen: (m: ChatMessage) => void;
  onCancel?: (m: ChatMessage) => void;
}) {
  const isVideoFile = (meta.mime ?? "").startsWith("video/");
  const mainPath = meta.files?.[0];
  const posterPath = m.kind === "VIDEO" ? meta.files?.[1] : undefined;
  const main = useSignedUrl(
    "chat",
    m.local || m.kind === "VIDEO" ? null : mainPath,
  );
  const poster = useSignedUrl("chat", m.local ? null : posterPath);
  const src = m.local ? meta.local_urls?.[0] : main;
  const posterSrc = m.local ? meta.local_urls?.[1] : poster;
  const size = box(meta);
  const gifVideo = useRef<HTMLVideoElement>(null);
  useKeepLooping(gifVideo, isVideoFile && m.kind !== "VIDEO" ? src : null);
  return (
    <div
      className="relative overflow-hidden rounded-xl bg-noite/40"
      style={size}
    >
      <button
        type="button"
        onClick={() => !m.local && onOpen(m)}
        className="relative block size-full"
        aria-label={
          m.kind === "VIDEO"
            ? "Abrir vídeo"
            : m.kind === "GIF"
              ? "Abrir GIF"
              : "Abrir foto"
        }
      >
        {m.kind === "VIDEO" ? (
          <>
            {posterSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={posterSrc}
                alt=""
                className="size-full object-cover"
                draggable={false}
              />
            ) : m.local && src ? (
              <video
                src={src}
                muted
                playsInline
                className="size-full object-cover"
              />
            ) : null}
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-noite/70 text-xl text-white">
                ▶
              </span>
            </span>
            {meta.duration ? (
              <span className="absolute bottom-1.5 left-1.5 rounded bg-noite/70 px-1.5 text-xs text-white">
                {formatDuration(meta.duration)}
              </span>
            ) : null}
          </>
        ) : src ? (
          isVideoFile ? (
            <video
              ref={gifVideo}
              src={src}
              muted
              autoPlay
              playsInline
              className="size-full object-cover"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={m.content ?? ""}
              className="size-full object-cover"
              draggable={false}
            />
          )
        ) : (
          <span className="block size-full animate-pulse bg-uva-clara/60" />
        )}
        {m.kind === "GIF" ? (
          <span className="absolute left-1.5 top-1.5 rounded bg-noite/70 px-1.5 text-[11px] font-bold text-white">
            GIF
          </span>
        ) : null}
      </button>
      <Progress value={progress} onCancel={() => onCancel?.(m)} />
    </div>
  );
}

function FileCard({
  m,
  meta,
  progress,
  onCancel,
}: {
  m: ChatMessage;
  meta: Meta;
  progress?: number;
  onCancel?: (m: ChatMessage) => void;
}) {
  const toast = useToast();
  const name = meta.name ?? "documento";
  const ext = name.includes(".")
    ? name.split(".").pop()!.toUpperCase().slice(0, 4)
    : "DOC";
  return (
    <div className="flex min-w-[220px] items-center gap-3 rounded-xl bg-noite/30 p-2.5">
      <span className="relative flex size-11 shrink-0 items-center justify-center rounded-lg bg-roxo text-[11px] font-bold text-white">
        {ext}
        <Progress value={progress} onCancel={() => onCancel?.(m)} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-bold">{name}</span>
        <span className="text-xs text-texto-3">
          {meta.size ? formatBytes(meta.size) : ""}
        </span>
      </span>
      {!m.local && meta.files?.[0] ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void downloadFile("chat", meta.files![0], name).catch(
              (err: Error) => toast(err.message, "erro"),
            );
          }}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={`Baixar ${name}`}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-uva-clara text-lg"
        >
          ⬇
        </button>
      ) : null}
    </div>
  );
}

const SPEEDS = [1, 1.5, 2];

/** Player da mensagem de voz: tocar/pausar, ondas com busca, velocidade 1x/1,5x/2x (RF-11). */
export function VoicePlayer({
  m,
  meta,
  progress,
  onCancel,
  localUrl,
}: {
  m?: ChatMessage;
  meta: Meta;
  progress?: number;
  onCancel?: (m: ChatMessage) => void;
  localUrl?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const near = useNearScreen(wrap);
  const path = m?.local || localUrl ? null : meta.files?.[0];
  // O áudio é baixado inteiro quando a mensagem chega perto da tela: o toque toca na hora.
  const blob = useMediaBlob("chat", path, near);
  // Link assinado só para o caso de tocar antes de baixar (ou se o download falhar).
  const remote = useSignedUrl("chat", blob ? null : path);
  // Depois de começar a tocar, a fonte não troca (trocar reiniciaria o áudio).
  const [pinned, setPinned] = useState<string | null>(null);
  const src =
    localUrl ??
    (m?.local
      ? meta.local_urls?.[0]
      : (pinned ?? blob ?? (blob === null ? remote : null)));
  const playable = src ?? remote;
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [dur, setDur] = useState(meta.duration ?? 0);
  const uid = useId();
  const bars = meta.waveform?.length
    ? meta.waveform
    : Array.from({ length: 32 }, (_, i) => 30 + ((i * 37) % 50));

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
  const toggle = () => {
    const a = audio.current;
    if (!a || !playable) return;
    if (playing) {
      stop();
      releasePlayback(uid);
      return;
    }
    claimPlayback(uid, stop);
    // Ainda baixando: toca pelo link mesmo (o play precisa sair no toque, no iPhone).
    if (!src) a.src = playable;
    setPinned(playable);
    a.playbackRate = speed;
    void a
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  };
  const seek = (ratio: number) => {
    const a = audio.current;
    if (!a || !dur) return;
    a.currentTime = Math.max(0, Math.min(dur, ratio * dur));
    setTime(a.currentTime);
  };
  const pct = dur ? time / dur : 0;

  return (
    <div
      ref={wrap}
      className="flex w-[240px] max-w-full items-center gap-2 py-1"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={toggle}
        disabled={!playable}
        aria-label={playing ? "Pausar" : "Ouvir mensagem de voz"}
        className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-lilas text-lg text-tinta disabled:opacity-50"
      >
        {playing ? "❚❚" : "▶"}
        {m ? (
          <Progress value={progress} onCancel={() => onCancel?.(m)} />
        ) : null}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div
          className="relative flex h-8 cursor-pointer items-center gap-[2px] overflow-hidden"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek((e.clientX - r.left) / r.width);
          }}
        >
          {bars.map((v, i) => (
            <span
              key={i}
              className={`min-w-[2px] max-w-[3px] flex-1 rounded-full ${i / bars.length <= pct ? "bg-mar" : "bg-texto-3/60"}`}
              style={{ height: `${Math.max(12, v)}%` }}
            />
          ))}
          <input
            type="range"
            min={0}
            max={Math.max(dur, 0.1)}
            step={0.1}
            value={time}
            onChange={(e) => seek(Number(e.target.value) / Math.max(dur, 0.1))}
            aria-label="Posição do áudio"
            className="absolute inset-0 opacity-0"
          />
        </div>
        <span className="text-[11px] text-texto-3">
          {formatDuration(playing || time ? time : dur)}
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
          setSpeed(next);
          if (audio.current) audio.current.playbackRate = next;
        }}
        aria-label={`Velocidade ${speed}x`}
        className="shrink-0 rounded-full bg-uva-clara px-2 py-1 text-xs font-bold"
      >
        {String(speed).replace(".", ",")}x
      </button>
      {playable ? (
        <audio
          ref={audio}
          src={src ?? undefined}
          preload="auto"
          onLoadedMetadata={(e) =>
            Number.isFinite(e.currentTarget.duration) &&
            setDur(e.currentTarget.duration)
          }
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setTime(0);
            releasePlayback(uid);
          }}
          onPause={() => setPlaying(false)}
        />
      ) : null}
    </div>
  );
}

/** Figurinha recebida/enviada: sem balão (RF-15). */
export function StickerBody({
  m,
  onOpen,
}: {
  m: ChatMessage;
  onOpen?: (m: ChatMessage) => void;
}) {
  const meta = (m.metadata ?? {}) as unknown as StickerData;
  if (!meta.image)
    return (
      <p className="text-sm italic text-texto-3">Figurinha indisponível.</p>
    );
  const view = (
    <StickerView
      s={meta}
      size={150}
      localImage={
        m.local
          ? (m.metadata as { local_image?: string })?.local_image
          : undefined
      }
    />
  );
  if (m.local || !onOpen) return view;
  // Tocar abre o painel da figurinha (salvar, favoritar). O botão de som continua separado.
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Figurinha${meta.label ? ` ${meta.label}` : ""}. Toque para salvar ou favoritar.`}
      onClick={() => onOpen(m)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onOpen(m);
        }
      }}
      className="cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-lilas"
    >
      {view}
    </div>
  );
}

/**
 * Visualizador de mídia em tela cheia (RF-10): zoom com pinça, duplo toque ou roda do mouse,
 * arrastar com zoom, vídeo com controles, baixar e passar para a próxima/anterior.
 */
export function MediaViewer({
  list,
  index,
  onIndex,
  onClose,
}: {
  list: ChatMessage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const m = list[index];
  const meta = metaOf(m);
  const toast = useToast();
  const isVideo = m.kind === "VIDEO" || (meta.mime ?? "").startsWith("video/");
  const url = useSignedUrl("chat", meta.files?.[0]);
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number } | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
    null,
  );
  const lastTap = useRef(0);
  const [gesturing, setGesturing] = useState(false);

  const [shownFor, setShownFor] = useState(m.id);
  if (shownFor !== m.id) {
    setShownFor(m.id);
    setZ({ s: 1, x: 0, y: 0 });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && index < list.length - 1) onIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, list.length, onClose, onIndex]);

  const down = (e: React.PointerEvent) => {
    if (isVideo) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setGesturing(true);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: z.s };
    } else {
      drag.current = { x: e.clientX, y: e.clientY, ox: z.x, oy: z.y };
      const now = Date.now();
      if (now - lastTap.current < 300)
        setZ((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }));
      lastTap.current = now;
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const s = Math.min(
        5,
        Math.max(
          1,
          (pinch.current.s * Math.hypot(a.x - b.x, a.y - b.y)) /
            pinch.current.d,
        ),
      );
      setZ((v) => ({ ...v, s }));
    } else if (drag.current && z.s > 1) {
      setZ((v) => ({
        ...v,
        x: drag.current!.ox + e.clientX - drag.current!.x,
        y: drag.current!.oy + e.clientY - drag.current!.y,
      }));
    }
  };
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!pointers.current.size) {
      setGesturing(false);
      const d = drag.current;
      drag.current = null;
      // Sem zoom: arrastar para os lados troca de mídia.
      if (d && z.s === 1) {
        const dx = e.clientX - d.x;
        if (dx < -60 && index < list.length - 1) onIndex(index + 1);
        if (dx > 60 && index > 0) onIndex(index - 1);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mídia"
      className="fixed inset-0 z-[70] flex flex-col bg-black"
    >
      <div className="flex shrink-0 items-center gap-2 px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 text-white">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="flex size-11 items-center justify-center text-2xl"
        >
          ✕
        </button>
        <span className="min-w-0 flex-1 truncate text-sm">
          <strong>{m.sender.nickname}</strong>
          {list.length > 1 ? (
            <span className="text-white/60">
              {" "}
              · {index + 1} de {list.length}
            </span>
          ) : null}
        </span>
        {meta.files?.[0] ? (
          <button
            type="button"
            onClick={() =>
              void downloadFile(
                "chat",
                meta.files![0],
                `braets-${m.id.slice(0, 8)}.${meta.files![0].split(".").pop() ?? "bin"}`,
              ).catch((err: Error) => toast(err.message, "erro"))
            }
            aria-label="Baixar"
            className="flex size-11 items-center justify-center text-xl"
          >
            ⬇
          </button>
        ) : null}
      </div>
      <div
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={(e) =>
          !isVideo &&
          setZ((v) => ({
            ...v,
            s: Math.min(5, Math.max(1, v.s - e.deltaY / 300)),
          }))
        }
      >
        {!url ? (
          <span className="text-white/60">Carregando…</span>
        ) : isVideo ? (
          <video
            src={url}
            controls
            autoPlay={m.kind === "VIDEO"}
            loop={m.kind === "GIF"}
            muted={m.kind === "GIF"}
            playsInline
            className="max-h-full max-w-full"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={m.content ?? ""}
            draggable={false}
            className="max-h-full max-w-full select-none object-contain"
            style={{
              transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`,
              transition: gesturing ? "none" : "transform .15s",
            }}
          />
        )}
        {index > 0 ? (
          <button
            type="button"
            onClick={() => onIndex(index - 1)}
            aria-label="Anterior"
            className="absolute left-1 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white sm:flex"
          >
            ‹
          </button>
        ) : null}
        {index < list.length - 1 ? (
          <button
            type="button"
            onClick={() => onIndex(index + 1)}
            aria-label="Próxima"
            className="absolute right-1 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white sm:flex"
          >
            ›
          </button>
        ) : null}
      </div>
      {m.content ? (
        <p className="shrink-0 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-2 text-center text-sm text-white">
          {m.content}
        </p>
      ) : (
        <div className="h-[env(safe-area-inset-bottom)]" />
      )}
    </div>
  );
}

/**
 * Miniatura da mensagem citada (resposta), como no WhatsApp: figurinha, foto, GIF ou capa do
 * vídeo. Outros tipos não têm miniatura (devolve null).
 */
export function ReplyThumb({
  kind,
  metadata,
  size = 44,
}: {
  kind: ChatMessage["kind"];
  metadata: unknown;
  size?: number;
}) {
  const meta = (metadata ?? {}) as Meta & {
    image?: string;
    image_mime?: string;
    local_image?: string;
  };
  const visual = kind === "IMAGE" || kind === "GIF" || kind === "VIDEO";
  const path = !visual
    ? null
    : kind === "VIDEO"
      ? meta.files?.[1]
      : meta.files?.[0];
  const remote = useSignedUrl("chat", path ?? null);
  if (kind === "GIFT") {
    const g = metadata as { thumb?: string; name?: string } | null;
    return g?.thumb?.startsWith("/") ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={g.thumb} alt="" aria-hidden width={size} height={size} className="shrink-0 rounded-md object-contain" />
    ) : null;
  }
  if (kind === "STICKER" && meta.image) {
    return (
      <span className="shrink-0" aria-hidden>
        <StickerView
          s={meta as unknown as StickerData}
          size={size}
          soundControl={false}
          localImage={meta.local_image}
        />
      </span>
    );
  }
  if (!visual) return null;
  const src = remote ?? meta.local_urls?.[kind === "VIDEO" ? 1 : 0] ?? null;
  const isVideo = kind !== "VIDEO" && (meta.mime ?? "").startsWith("video/");
  return (
    <span
      className="relative shrink-0 overflow-hidden rounded-md bg-noite/40"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {src ? (
        isVideo ? (
          <video
            src={src}
            muted
            playsInline
            preload="metadata"
            className="size-full object-cover"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            draggable={false}
            className="size-full object-cover"
          />
        )
      ) : null}
      {kind === "VIDEO" ? (
        <span className="absolute inset-0 flex items-center justify-center text-xs text-white">
          ▶
        </span>
      ) : null}
    </span>
  );
}
