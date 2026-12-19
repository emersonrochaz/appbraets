"use client";
import { useEffect, useMemo, useState } from "react";
import { Sheet } from "@/components/overlay";
import { Spinner } from "@/components/ui";
import { decodeAudio, extFor, formatBytes, formatDuration, imageSize, normalizeMime, videoInfo, waveformOf } from "@/lib/chat-media";
import { compressImageWithSize } from "@/lib/image";
import type { MessageKind } from "@/lib/chat";
import type { UploadFamily } from "../../actions";
import type { VoiceResult } from "./voice";

export type Upload = { blob: Blob; mime: string; ext: string; expect: UploadFamily[]; path?: string };

/** Um envio de arquivo: o que sobe, o que vai na mensagem e os links locais para a prévia. */
export type Job = {
  kind: Exclude<MessageKind, "TEXT" | "STICKER" | "POLL" | "SYSTEM" | "GIFT" | "STORY_REPLY">;
  uploads: Upload[];
  /** Arquivos que já estão no servidor (reenviar GIF). */
  existing?: string[];
  meta: { width?: number; height?: number; duration?: number; waveform?: number[]; name?: string; size?: number; mime?: string };
  localUrls: string[];
  abort?: AbortController;
};

export type Source = "media" | "doc" | "audio" | "gif";

/** Prepara um arquivo escolhido: reduz fotos, tira capa de vídeo, mede áudio. */
export async function prepareFile(file: File, source: Source): Promise<Job> {
  const mime = normalizeMime(file);
  if (source === "doc") {
    return {
      kind: "FILE",
      uploads: [{ blob: file, mime, ext: extFor(mime, file.name), expect: ["doc", "image", "gif", "video", "audio"] }],
      meta: { name: file.name.slice(0, 120), size: file.size, mime },
      localUrls: [],
    };
  }
  if (source === "audio" || mime.startsWith("audio/")) {
    let duration = 0;
    let waveform: number[] | undefined;
    try {
      const buf = await decodeAudio(file);
      duration = buf.duration;
      waveform = waveformOf(buf);
    } catch {
      duration = await mediaDuration(file);
    }
    return {
      kind: "VOICE",
      uploads: [{ blob: file, mime, ext: extFor(mime, file.name), expect: ["audio"] }],
      meta: { duration, waveform, size: file.size, mime },
      localUrls: [URL.createObjectURL(file)],
    };
  }
  if (mime === "image/gif" || (source === "gif" && mime.startsWith("video/"))) {
    const dims = mime.startsWith("video/") ? await videoInfo(file) : await imageSize(file);
    return {
      kind: "GIF",
      uploads: [{ blob: file, mime, ext: extFor(mime), expect: ["gif", "video"] }],
      meta: { width: dims.width, height: dims.height, size: file.size, mime },
      localUrls: [URL.createObjectURL(file)],
    };
  }
  if (mime.startsWith("image/")) {
    const c = await compressImageWithSize(file, 1600, 0.85);
    return {
      kind: "IMAGE",
      uploads: [{ blob: c.file, mime: c.file.type, ext: extFor(c.file.type), expect: ["image"] }],
      meta: { width: c.width, height: c.height, size: c.file.size, mime: c.file.type },
      localUrls: [URL.createObjectURL(c.file)],
    };
  }
  if (mime.startsWith("video/")) {
    const info = await videoInfo(file);
    const uploads: Upload[] = [{ blob: file, mime, ext: extFor(mime), expect: ["video"] }];
    const urls = [URL.createObjectURL(file)];
    if (info.poster) {
      uploads.push({ blob: info.poster, mime: "image/jpeg", ext: "jpg", expect: ["image"] });
      urls.push(URL.createObjectURL(info.poster));
    }
    return { kind: "VIDEO", uploads, meta: { width: info.width, height: info.height, duration: info.duration, size: file.size, mime }, localUrls: urls };
  }
  throw new Error("Tipo de arquivo não aceito.");
}

export function voiceJob(v: VoiceResult): Job {
  return {
    kind: "VOICE",
    uploads: [{ blob: v.blob, mime: v.mime, ext: extFor(v.mime), expect: ["audio"] }],
    meta: { duration: v.duration, waveform: v.waveform, size: v.blob.size, mime: v.mime },
    localUrls: [URL.createObjectURL(v.blob)],
  };
}

async function mediaDuration(file: Blob): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    const a = new Audio();
    a.preload = "metadata";
    a.src = url;
    await new Promise<void>((res) => {
      a.onloadedmetadata = () => res();
      a.onerror = () => res();
      setTimeout(res, 3000);
    });
    return Number.isFinite(a.duration) ? a.duration : 0;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Prévia antes de enviar (RF-10): mostra cada arquivo, deixa tirar algum e escrever a legenda
 * (vai na primeira foto/vídeo/documento, como no WhatsApp).
 */
export function AttachPreview({
  files,
  source,
  maxMb,
  onClose,
  onSend,
}: {
  files: File[] | null;
  source: Source;
  maxMb: number;
  onClose: () => void;
  onSend: (jobs: Job[], caption: string) => void;
}) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [forFiles, setForFiles] = useState<File[] | null>(null);
  if (files !== forFiles) {
    setForFiles(files);
    setJobs(null);
    setErrors([]);
    setCaption("");
  }

  useEffect(() => {
    if (!files) return;
    let alive = true;
    void (async () => {
      const ok: Job[] = [];
      const bad: string[] = [];
      for (const f of files) {
        if (f.size > maxMb * 1024 * 1024) {
          bad.push(`${f.name}: maior que ${maxMb} MB.`);
          continue;
        }
        try {
          ok.push(await prepareFile(f, source));
        } catch (e) {
          bad.push(`${f.name}: ${(e as Error).message}`);
        }
      }
      if (alive) {
        setJobs(ok);
        setErrors(bad);
      } else ok.forEach((j) => j.localUrls.forEach((u) => URL.revokeObjectURL(u)));
    })();
    return () => {
      alive = false;
    };
  }, [files, source, maxMb]);

  const total = useMemo(() => (jobs ?? []).reduce((n, j) => n + j.uploads.reduce((a, u) => a + u.blob.size, 0), 0), [jobs]);

  const close = () => {
    jobs?.forEach((j) => j.localUrls.forEach((u) => URL.revokeObjectURL(u)));
    onClose();
  };

  return (
    <Sheet open={files !== null} onClose={close} title={source === "doc" ? "Enviar documento" : "Enviar"}>
      {jobs === null ? (
        <span className="flex items-center justify-center gap-2 py-8 text-texto-2">
          <Spinner /> Preparando…
        </span>
      ) : (
        <div className="flex flex-col gap-3">
          {errors.length ? (
            <ul className="rounded-xl bg-coral/15 p-3 text-sm text-coral">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          ) : null}
          {jobs.length ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {jobs.map((j, i) => (
                <div key={i} className="relative shrink-0">
                  <JobThumb j={j} />
                  <button
                    type="button"
                    onClick={() => {
                      j.localUrls.forEach((u) => URL.revokeObjectURL(u));
                      setJobs(jobs.filter((x) => x !== j));
                    }}
                    aria-label="Tirar este arquivo"
                    className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-noite/80 text-sm text-white"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-texto-2">Nenhum arquivo para enviar.</p>
          )}
          {jobs.length && jobs[0].kind !== "VOICE" ? (
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value.slice(0, 1024))}
              rows={2}
              placeholder="Legenda (opcional)"
              aria-label="Legenda"
              className="rounded-xl border border-borda bg-uva-clara px-3 py-2 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
            />
          ) : null}
          <button
            type="button"
            disabled={!jobs.length}
            onClick={() => onSend(jobs, caption.trim())}
            className="h-12 rounded-full bg-roxo font-bold text-white disabled:opacity-40"
          >
            Enviar {jobs.length > 1 ? `${jobs.length} arquivos` : ""} · {formatBytes(total)}
          </button>
        </div>
      )}
    </Sheet>
  );
}

function JobThumb({ j }: { j: Job }) {
  const url = j.localUrls[1] ?? j.localUrls[0];
  if (j.kind === "IMAGE" || (j.kind === "GIF" && !j.meta.mime?.startsWith("video/"))) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="h-40 max-w-[240px] rounded-xl object-cover" />;
  }
  if (j.kind === "VIDEO" || j.kind === "GIF") {
    return (
      <span className="relative block">
        {j.localUrls[1] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={j.localUrls[1]} alt="" className="h-40 max-w-[240px] rounded-xl object-cover" />
        ) : (
          <video src={j.localUrls[0]} muted playsInline className="h-40 max-w-[240px] rounded-xl object-cover" />
        )}
        <span className="absolute bottom-1 left-1 rounded bg-noite/70 px-1.5 text-xs text-white">
          {j.kind === "GIF" ? "GIF" : `▶ ${formatDuration(j.meta.duration ?? 0)}`}
        </span>
      </span>
    );
  }
  return (
    <span className="flex h-20 w-56 items-center gap-2 rounded-xl bg-uva-clara p-3">
      <span className="text-2xl">{j.kind === "VOICE" ? "🎵" : "📄"}</span>
      <span className="flex min-w-0 flex-col text-sm">
        <strong className="truncate">{j.meta.name ?? (j.kind === "VOICE" ? "Áudio" : "Arquivo")}</strong>
        <span className="text-xs text-texto-3">
          {formatBytes(j.meta.size ?? 0)}
          {j.meta.duration ? ` · ${formatDuration(j.meta.duration)}` : ""}
        </span>
      </span>
    </span>
  );
}
