"use client";
import { useEffect, useState, type RefObject } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type Bucket = "chat" | "stickers" | "stories" | "posts" | "reels";

/** Tipos aceitos em cada botão do anexo (o servidor confere de novo pelos primeiros bytes). */
export const ACCEPT = {
  media: "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,video/mp4,video/quicktime,video/webm",
  doc: ".pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,application/pdf,text/plain,text/csv,application/zip",
  audio: "audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.webm",
  stickerSource: "image/png,image/webp,image/jpeg,image/gif,video/mp4,video/quicktime,video/webm",
};

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/aac": "aac",
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
  "application/pdf": "pdf", "text/plain": "txt", "text/csv": "csv", "application/zip": "zip",
};

/** Tipo que o Storage aceita para este arquivo (alguns celulares mandam vazio ou genérico). */
export function normalizeMime(file: File): string {
  const t = (file.type || "").toLowerCase().split(";")[0];
  if (t && t !== "application/octet-stream") return t === "audio/x-m4a" ? "audio/mp4" : t;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const byExt: Record<string, string> = {
    pdf: "application/pdf", txt: "text/plain", csv: "text/csv", zip: "application/zip",
    doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
    mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav",
    mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", gif: "image/gif", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  };
  return byExt[ext] ?? "application/octet-stream";
}

export function extFor(mime: string, fallbackName?: string) {
  return EXT[mime] ?? fallbackName?.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) ?? "bin";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

export function formatDuration(s: number) {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/**
 * Sobe um arquivo para o Storage com progresso e cancelamento (o cliente do Supabase não
 * informa o progresso). A permissão é a mesma: o token da pessoa + as regras do bucket.
 */
export async function uploadWithProgress(bucket: Bucket, path: string, blob: Blob, contentType: string,
                                         onProgress?: (p: number) => void, signal?: AbortSignal): Promise<void> {
  const { data } = await supabaseBrowser().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Entre de novo.");
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${SUPABASE_URL}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", SUPABASE_ANON_KEY);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "max-age=31536000");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = "Não deu para enviar o arquivo.";
      try {
        const body = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        if (/size|large/i.test(body.message ?? body.error ?? "")) msg = "Arquivo grande demais.";
        else if (/mime|type/i.test(body.message ?? body.error ?? "")) msg = "Tipo de arquivo não aceito.";
        else if (xhr.status === 403) msg = "Você não pode enviar arquivos nesta conversa.";
      } catch {}
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error("Sem conexão. Tente de novo."));
    xhr.onabort = () => reject(new DOMException("cancelado", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(blob);
  });
}

// ------------------------------------------------------------------ links assinados

const cache = new Map<string, { url: string; exp: number }>();
const pending = new Map<Bucket, Map<string, ((u: string | null) => void)[]>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** Figurinhas oficiais que vêm junto com o app (public/figurinhas): o caminho já é o link. */
export const isStaticPath = (path: string) => path.startsWith("/figurinhas/");

/** Link assinado (1 h) de um arquivo privado. Pedidos do mesmo instante vão num lote só. */
export function signedUrl(bucket: Bucket, path: string): Promise<string | null> {
  if (isStaticPath(path)) return Promise.resolve(path);
  const key = `${bucket}:${path}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return Promise.resolve(hit.url);
  return new Promise((resolve) => {
    const b = pending.get(bucket) ?? new Map();
    pending.set(bucket, b);
    b.set(path, [...(b.get(path) ?? []), resolve]);
    flushTimer ??= setTimeout(flush, 15);
  });
}

export function cachedUrl(bucket: Bucket, path: string): string | null {
  if (isStaticPath(path)) return path;
  const hit = cache.get(`${bucket}:${path}`);
  return hit && hit.exp > Date.now() + 60_000 ? hit.url : null;
}

async function flush() {
  flushTimer = null;
  const batches = [...pending.entries()];
  pending.clear();
  for (const [bucket, map] of batches) {
    const paths = [...map.keys()];
    for (let i = 0; i < paths.length; i += 100) {
      const slice = paths.slice(i, i + 100);
      const { data } = await supabaseBrowser().storage.from(bucket).createSignedUrls(slice, 3600);
      for (const p of slice) {
        const url = data?.find((d) => d.path === p)?.signedUrl ?? null;
        if (url) cache.set(`${bucket}:${p}`, { url, exp: Date.now() + 3600_000 });
        map.get(p)?.forEach((r) => r(url));
      }
    }
  }
}

/** Link assinado para usar num componente (null enquanto carrega ou se não houver acesso). */
export function useSignedUrl(bucket: Bucket, path: string | null | undefined): string | null {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path || cachedUrl(bucket, path)) return;
    let alive = true;
    void signedUrl(bucket, path).then((url) => alive && setState({ path, url }));
    return () => {
      alive = false;
    };
  }, [bucket, path]);
  if (!path) return null;
  return cachedUrl(bucket, path) ?? (state?.path === path ? state.url : null);
}

// ---------------------------------------------------------------------------
// Áudios e figurinhas animadas ficam na memória do aparelho (link blob:). Assim o som sai na
// hora do toque (o iPhone só começa a baixar um <audio> quando ele toca) e a animação consegue
// recomeçar (vídeo gravado no navegador não tem índice e o "loop" do navegador trava nele).
// ---------------------------------------------------------------------------
const blobCache = new Map<string, string>();
const blobPending = new Map<string, Promise<string | null>>();
const BLOB_MAX = 150;

export function cachedBlob(bucket: Bucket, path: string): string | null {
  if (isStaticPath(path)) return path;
  return blobCache.get(`${bucket}:${path}`) ?? null;
}

/** Baixa o arquivo inteiro uma vez e devolve um link blob: (ou null se não der). */
export function prefetchBlob(bucket: Bucket, path: string): Promise<string | null> {
  if (isStaticPath(path)) return Promise.resolve(path);
  const key = `${bucket}:${path}`;
  const hit = blobCache.get(key);
  if (hit) return Promise.resolve(hit);
  let p = blobPending.get(key);
  if (!p) {
    p = (async () => {
      const url = await signedUrl(bucket, path);
      if (!url) return null;
      const r = await fetch(url);
      if (!r.ok) return null;
      const obj = URL.createObjectURL(await r.blob());
      blobCache.set(key, obj);
      if (blobCache.size > BLOB_MAX) {
        const [oldKey, oldUrl] = blobCache.entries().next().value as [string, string];
        blobCache.delete(oldKey);
        setTimeout(() => URL.revokeObjectURL(oldUrl), 60_000);
      }
      return obj;
    })()
      .catch(() => null)
      .finally(() => blobPending.delete(key));
    blobPending.set(key, p);
  }
  return p;
}

/**
 * Link blob: de um arquivo privado, baixado quando `enabled` (ex.: perto da tela).
 * undefined = ainda não baixou; null = sem arquivo ou não deu para baixar (use o link assinado).
 */
export function useMediaBlob(bucket: Bucket, path: string | null | undefined, enabled = true): string | null | undefined {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path || !enabled || cachedBlob(bucket, path)) return;
    let alive = true;
    void prefetchBlob(bucket, path).then((url) => alive && setState({ path, url }));
    return () => {
      alive = false;
    };
  }, [bucket, path, enabled]);
  if (!path) return null;
  return cachedBlob(bucket, path) ?? (state?.path === path ? state.url : undefined);
}

/** Fica true quando o elemento chega perto da tela (e continua true). */
export function useNearScreen(ref: RefObject<Element | null>, margin = "400px"): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") {
      const t = setTimeout(() => setNear(true), 0);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin, near]);
  return near;
}

/**
 * Mantém um vídeo mudo (figurinha animada, GIF) rodando sem parar: recomeça no fim mesmo
 * quando o arquivo não deixa voltar ao início, e volta a tocar se o sistema pausar (app em
 * segundo plano, outro som tocando, rolagem no iPhone).
 */
export function useKeepLooping(ref: RefObject<HTMLVideoElement | null>, src: string | null | undefined) {
  useEffect(() => {
    const v = ref.current;
    if (!v || !src) return;
    let alive = true;
    const resume = () => {
      if (!alive || document.hidden || !v.isConnected || !v.paused) return;
      void v.play().catch(() => {});
    };
    const restart = () => {
      if (!alive) return;
      try {
        v.currentTime = 0;
      } catch {
        /* sem índice: recarrega abaixo */
      }
      void v.play().catch(() => {});
      // Arquivo sem índice não volta ao começo: recarrega (vem da memória, é instantâneo).
      setTimeout(() => {
        if (alive && (v.ended || v.paused)) {
          v.load();
          void v.play().catch(() => {});
        }
      }, 250);
    };
    const onPause = () => setTimeout(resume, 300);
    v.addEventListener("ended", restart);
    v.addEventListener("pause", onPause);
    document.addEventListener("visibilitychange", resume);
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && resume())
        : null;
    io?.observe(v);
    // Rede de segurança: se ficou parado sem motivo, volta a rodar.
    let last = -1;
    const watchdog = setInterval(() => {
      if (document.hidden) return;
      if (v.ended) restart();
      else if (!v.paused && v.readyState >= 2 && v.currentTime === last) restart();
      else resume();
      last = v.currentTime;
    }, 3000);
    return () => {
      alive = false;
      v.removeEventListener("ended", restart);
      v.removeEventListener("pause", onPause);
      document.removeEventListener("visibilitychange", resume);
      io?.disconnect();
      clearInterval(watchdog);
    };
  }, [ref, src]);
}

/** Baixar com o nome original (link assinado com "download"). */
export async function downloadFile(bucket: Bucket, path: string, name: string) {
  const { data, error } = await supabaseBrowser().storage.from(bucket).createSignedUrl(path, 120, { download: name });
  if (error || !data) throw new Error("Não deu para baixar o arquivo.");
  const a = document.createElement("a");
  a.href = data.signedUrl;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ------------------------------------------------------------------ informações da mídia

/** Medidas, duração e uma capa (JPEG pequeno) de um vídeo escolhido. */
export async function videoInfo(file: Blob): Promise<{ width: number; height: number; duration: number; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "metadata";
    v.src = url;
    await new Promise<void>((res, rej) => {
      v.onloadedmetadata = () => res();
      v.onerror = () => rej(new Error("Não deu para abrir esse vídeo."));
    });
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    const width = v.videoWidth || 0;
    const height = v.videoHeight || 0;
    let poster: Blob | null = null;
    try {
      v.currentTime = Math.min(0.2, duration / 2 || 0);
      await new Promise<void>((res) => {
        v.onseeked = () => res();
        setTimeout(res, 1500);
      });
      const scale = Math.min(1, 480 / Math.max(width, height, 1));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(width * scale));
      c.height = Math.max(1, Math.round(height * scale));
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
      poster = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.75));
    } catch {
      poster = null;
    }
    return { width, height, duration, poster };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return { width: 0, height: 0 };
  const r = { width: bmp.width, height: bmp.height };
  bmp.close();
  return r;
}

let ctx: AudioContext | null = null;
export function audioContext() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx ??= new AC();
  return ctx;
}

export async function decodeAudio(blob: Blob): Promise<AudioBuffer> {
  const buf = await blob.arrayBuffer();
  return await new Promise<AudioBuffer>((res, rej) => {
    const p = audioContext().decodeAudioData(buf, res, () => rej(new Error("Esse arquivo não tem um áudio que o celular consiga ler.")));
    if (p && typeof p.catch === "function") p.catch(() => {});
  });
}

/** Ondas do áudio (até 48 barras, 0–100) para o player da mensagem de voz. */
export function waveformOf(buffer: AudioBuffer, bars = 48): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / bars));
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    let sum = 0;
    for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j++) sum += data[j] * data[j];
    out.push(Math.sqrt(sum / step));
  }
  const max = Math.max(...out, 0.0001);
  return out.map((v) => Math.round((v / max) * 100));
}

// ------------------------------------------------------------------ um áudio por vez (RF-11, RF-15)

let current: { id: string; stop: () => void } | null = null;

/** Começa a tocar algo: o que estava tocando (voz, figurinha sonora) para. */
export function claimPlayback(id: string, stop: () => void) {
  if (current && current.id !== id) current.stop();
  current = { id, stop };
}

export function releasePlayback(id: string) {
  if (current?.id === id) current = null;
}

/** Ao sair da conversa ou o app ir para o fundo: para tudo. */
export function stopAllPlayback() {
  current?.stop();
  current = null;
}

/** Melhor formato que este navegador grava (iPhone: MP4/AAC; Android/PC: WebM/Opus). */
export function recorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}
