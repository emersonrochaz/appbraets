"use client";
/**
 * Montagem de figurinhas no próprio aparelho (Bræts Stickers+ RF-17): recorte quadrado,
 * remover fundo de cor lisa, contorno, texto e emoji. Tudo em <canvas>, sem enviar a foto a
 * serviços de fora.
 */

export type Crop = { zoom: number; x: number; y: number };
export type Edits = {
  crop: Crop;
  removeBg: boolean;
  tolerance: number;
  outline: boolean;
  outlineWidth: number;
  outlineColor: string;
  text: string;
  textPos: "top" | "bottom";
  textColor: string;
  emoji: string;
  emojiCorner: "tl" | "tr" | "bl" | "br";
};

export const DEFAULT_EDITS: Edits = {
  crop: { zoom: 1, x: 0, y: 0 },
  removeBg: false,
  tolerance: 30,
  outline: false,
  outlineWidth: 10,
  outlineColor: "#ffffff",
  text: "",
  textPos: "bottom",
  textColor: "#ffffff",
  emoji: "",
  emojiCorner: "tr",
};

type Drawable = CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number };

function dims(src: Drawable) {
  const w = (src as HTMLVideoElement).videoWidth || (src as { width: number }).width || 1;
  const h = (src as HTMLVideoElement).videoHeight || (src as { height: number }).height || 1;
  return { w, h };
}

/** Região quadrada da fonte conforme zoom e deslocamento (x/y de -1 a 1). */
export function cropRect(src: Drawable, c: Crop) {
  const { w, h } = dims(src);
  const side = Math.min(w, h) / Math.max(1, c.zoom);
  const maxX = (w - side) / 2;
  const maxY = (h - side) / 2;
  const sx = w / 2 - side / 2 + c.x * maxX;
  const sy = h / 2 - side / 2 + c.y * maxY;
  return { sx, sy, side };
}

let work: HTMLCanvasElement | null = null;
let sil: HTMLCanvasElement | null = null;

function canvas(ref: "work" | "sil", size: number) {
  let c = ref === "work" ? work : sil;
  if (!c) {
    c = document.createElement("canvas");
    if (ref === "work") work = c;
    else sil = c;
  }
  if (c.width !== size) {
    c.width = size;
    c.height = size;
  }
  return c;
}

/** Desenha a figurinha pronta em `out` (quadrado `size`×`size`, fundo transparente). */
export function renderSticker(out: HTMLCanvasElement, src: Drawable, e: Edits, size: number, opts: { allowBg?: boolean; allowOutline?: boolean } = {}) {
  if (out.width !== size) {
    out.width = size;
    out.height = size;
  }
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.clearRect(0, 0, size, size);
  const outline = e.outline && opts.allowOutline !== false;
  const margin = outline ? Math.round(e.outlineWidth * (size / 512)) + 2 : 0;
  const inner = size - margin * 2;

  // 1. recorte
  const w = canvas("work", size);
  const wc = w.getContext("2d", { willReadFrequently: true })!;
  wc.clearRect(0, 0, size, size);
  const r = cropRect(src, e.crop);
  wc.drawImage(src, r.sx, r.sy, r.side, r.side, margin, margin, inner, inner);

  // 2. fundo de cor lisa (pega a cor dos cantos)
  if (e.removeBg && opts.allowBg !== false) {
    const img = wc.getImageData(0, 0, size, size);
    const d = img.data;
    const corners = [
      [margin + 2, margin + 2],
      [size - margin - 3, margin + 2],
      [margin + 2, size - margin - 3],
      [size - margin - 3, size - margin - 3],
    ];
    let rr = 0, gg = 0, bb = 0;
    for (const [x, y] of corners) {
      const i = (y * size + x) * 4;
      rr += d[i];
      gg += d[i + 1];
      bb += d[i + 2];
    }
    rr /= 4;
    gg /= 4;
    bb /= 4;
    const tol = (e.tolerance / 100) * 442;
    const soft = tol * 0.35 + 1;
    for (let i = 0; i < d.length; i += 4) {
      const dist = Math.hypot(d[i] - rr, d[i + 1] - gg, d[i + 2] - bb);
      if (dist < tol) d[i + 3] = 0;
      else if (dist < tol + soft) d[i + 3] = Math.min(d[i + 3], Math.round(((dist - tol) / soft) * 255));
    }
    wc.putImageData(img, 0, 0);
  }

  // 3. contorno: silhueta "engordada" pintada de uma cor, por baixo
  if (outline) {
    const s = canvas("sil", size);
    const sc = s.getContext("2d")!;
    sc.clearRect(0, 0, size, size);
    const rad = Math.max(1, Math.round(e.outlineWidth * (size / 512)));
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      sc.drawImage(w, Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    sc.globalCompositeOperation = "source-in";
    sc.fillStyle = e.outlineColor;
    sc.fillRect(0, 0, size, size);
    sc.globalCompositeOperation = "source-over";
    ctx.drawImage(s, 0, 0);
  }
  ctx.drawImage(w, 0, 0);

  // 4. texto
  const text = e.text.trim();
  if (text) {
    let font = Math.round(size * 0.13);
    ctx.textAlign = "center";
    ctx.textBaseline = e.textPos === "top" ? "top" : "bottom";
    do {
      ctx.font = `${font}px "Lilita One", "Arial Black", sans-serif`;
      if (ctx.measureText(text).width <= size * 0.92) break;
      font -= 2;
    } while (font > size * 0.05);
    const y = e.textPos === "top" ? size * 0.04 : size * 0.96;
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(3, font * 0.18);
    ctx.strokeStyle = "#000000";
    ctx.strokeText(text, size / 2, y, size * 0.94);
    ctx.fillStyle = e.textColor;
    ctx.fillText(text, size / 2, y, size * 0.94);
  }

  // 5. emoji num canto
  if (e.emoji) {
    const es = Math.round(size * 0.24);
    ctx.font = `${es}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const cx = e.emojiCorner.endsWith("l") ? es * 0.65 : size - es * 0.65;
    const cy = e.emojiCorner.startsWith("t") ? es * 0.65 : size - es * 0.65;
    ctx.fillText(e.emoji, cx, cy);
  }
}

/** Exporta o canvas como WebP (ou PNG, se o navegador não gerar WebP) dentro do limite. */
export async function exportImage(c: HTMLCanvasElement, maxBytes: number): Promise<Blob> {
  for (const q of [0.92, 0.82, 0.7, 0.55]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", q));
    if (b && b.type === "image/webp") {
      if (b.size <= maxBytes) return b;
      continue;
    }
    break;
  }
  const png = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (png && png.size <= maxBytes) return png;
  throw new Error("A figurinha ficou grande demais. Diminua o zoom ou tire detalhes.");
}

export function videoRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

/**
 * Figurinha animada a partir de um vídeo: toca o trecho escolhido, desenha cada quadro com as
 * edições num canvas e grava esse canvas (WebM no Android/PC, MP4 no iPhone). Sem áudio aqui:
 * o som da figurinha é um arquivo separado, ligado por id (RF-18).
 */
export async function recordVideoSticker(
  video: HTMLVideoElement,
  e: Edits,
  size: number,
  start: number,
  length: number,
  maxBytes: number,
  onProgress: (p: number) => void,
): Promise<{ blob: Blob; mime: string; durationMs: number }> {
  const mime = videoRecorderMime();
  if (!mime) throw new Error("Este navegador não consegue criar figurinhas animadas. Use uma foto ou um GIF.");
  const out = document.createElement("canvas");
  out.width = size;
  out.height = size;
  const stream = (out as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(24);
  const bitrate = Math.max(150_000, Math.min(1_200_000, Math.floor((maxBytes * 8 * 0.8) / Math.max(1, length))));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
  const chunks: Blob[] = [];
  rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
  const done = new Promise<void>((res) => (rec.onstop = () => res()));

  video.muted = true;
  video.pause();
  video.currentTime = start;
  await new Promise<void>((res) => {
    video.onseeked = () => res();
    setTimeout(res, 1500);
  });
  renderSticker(out, video, e, size, { allowBg: false, allowOutline: false });
  rec.start(200);
  await video.play();
  const t0 = performance.now();
  await new Promise<void>((res) => {
    const tick = () => {
      const el = (performance.now() - t0) / 1000;
      renderSticker(out, video, e, size, { allowBg: false, allowOutline: false });
      onProgress(Math.min(1, el / length));
      if (el >= length || video.ended) return res();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  video.pause();
  rec.stop();
  await done;
  stream.getTracks().forEach((t) => t.stop());
  const blob = new Blob(chunks, { type: mime.split(";")[0] });
  if (blob.size > maxBytes) throw new Error("A animação ficou grande demais. Use um trecho menor.");
  return { blob, mime: mime.split(";")[0], durationMs: Math.round(Math.min(length, video.duration - start) * 1000) };
}
