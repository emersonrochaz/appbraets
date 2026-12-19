"use client";
import { audioContext, decodeAudio, recorderMime } from "@/lib/chat-media";

/** Toca um trecho do áudio com o volume escolhido (prévia). Devolve a função que para. */
export function playSegment(buffer: AudioBuffer, start: number, end: number, volume: number, onEnd?: () => void): () => void {
  const ctx = audioContext();
  void ctx.resume();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g).connect(ctx.destination);
  src.onended = () => onEnd?.();
  src.start(0, start, Math.max(0.05, end - start));
  return () => {
    try {
      src.stop();
    } catch {}
  };
}

/**
 * Gera o arquivo de áudio da figurinha: corta o trecho, aplica o volume e grava comprimido
 * (Opus/WebM no Android e PC, AAC/MP4 no iPhone). Leva o tempo do próprio trecho (até 15 s).
 */
export async function exportSegment(buffer: AudioBuffer, start: number, end: number, volume: number, onProgress?: (p: number) => void): Promise<{ blob: Blob; mime: string; ms: number }> {
  const mime = recorderMime();
  if (!mime) throw new Error("Este navegador não grava áudio.");
  const ctx = audioContext();
  await ctx.resume();
  const dest = ctx.createMediaStreamDestination();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g).connect(dest);
  const rec = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 64000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((res) => (rec.onstop = () => res()));
  const length = Math.max(0.1, end - start);
  rec.start(200);
  const t0 = performance.now();
  const timer = setInterval(() => onProgress?.(Math.min(1, (performance.now() - t0) / 1000 / length)), 150);
  await new Promise<void>((res) => {
    src.onended = () => res();
    src.start(0, start, length);
  });
  clearInterval(timer);
  // Pequena folga para o último pedaço entrar.
  await new Promise((r) => setTimeout(r, 120));
  rec.stop();
  await stopped;
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), mime: mime.split(";")[0], ms: Math.round(length * 1000) };
}

/** Gravar a voz para a figurinha (até `max` segundos). */
export async function recordClip(max: number, onTick: (s: number) => void): Promise<{ stop: () => void; result: Promise<Blob> }> {
  const mime = recorderMime();
  if (!mime || !navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador não grava áudio.");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Error("Libere o microfone para o Braets nas configurações do celular.");
  }
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const t0 = performance.now();
  const timer = setInterval(() => {
    const s = (performance.now() - t0) / 1000;
    onTick(s);
    if (s >= max) stop();
  }, 100);
  const result = new Promise<Blob>((res) => {
    rec.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      res(new Blob(chunks, { type: mime.split(";")[0] }));
    };
  });
  function stop() {
    if (rec.state !== "inactive") rec.stop();
  }
  rec.start(200);
  return { stop, result };
}

/** O áudio tem som de verdade (não é só silêncio)? */
export function hasSound(buffer: AudioBuffer): boolean {
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    const step = Math.max(1, Math.floor(d.length / 20000));
    for (let i = 0; i < d.length; i += step) if (Math.abs(d[i]) > 0.003) return true;
  }
  return false;
}

/**
 * Tira o som de um trecho do vídeo tocando-o escondido e gravando o que sai dele. É o caminho
 * que funciona no iPhone, onde o navegador não lê o áudio direto de um arquivo de vídeo (.MOV/MP4).
 * Precisa ser chamado direto do toque no botão (o iPhone só deixa tocar com som assim).
 */
export function captureVideoAudio(url: string, start: number, length: number, onProgress?: (p: number) => void): Promise<AudioBuffer> {
  const mime = recorderMime();
  if (!mime || typeof MediaRecorder === "undefined") return Promise.reject(new Error("Este navegador não grava áudio."));
  const ctx = audioContext();
  void ctx.resume();
  const v = document.createElement("video");
  v.src = url;
  v.playsInline = true;
  v.preload = "auto";
  v.setAttribute("playsinline", "");
  v.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(v);
  const node = ctx.createMediaElementSource(v);
  const dest = ctx.createMediaStreamDestination();
  node.connect(dest); // só para a gravação: a pessoa não ouve nada
  const first = v.play(); // dentro do toque

  const cleanup = () => {
    v.pause();
    node.disconnect();
    v.removeAttribute("src");
    v.load();
    v.remove();
  };

  return (async () => {
    try {
      await first;
    } catch {
      throw new Error("O celular não deixou tocar o vídeo. Toque de novo em “Do vídeo”.");
    }
    v.pause();
    const from = Math.max(0, Math.min(start, (Number.isFinite(v.duration) ? v.duration : start + length) - 0.2));
    const until = Number.isFinite(v.duration) ? Math.min(v.duration, from + length) : from + length;
    if (Math.abs(v.currentTime - from) > 0.05) {
      await new Promise<void>((res) => {
        v.onseeked = () => res();
        v.currentTime = from;
        setTimeout(res, 2000);
      });
    }
    const rec = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 96000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((res) => (rec.onstop = () => res()));
    rec.start(200);
    await v.play();
    await new Promise<void>((res) => {
      const tick = setInterval(() => {
        onProgress?.(Math.min(1, (v.currentTime - from) / Math.max(0.1, until - from)));
        if (v.currentTime >= until || v.ended || v.paused) {
          clearInterval(tick);
          res();
        }
      }, 50);
    });
    v.pause();
    await new Promise((r) => setTimeout(r, 120));
    rec.stop();
    await stopped;
    const buf = await decodeAudio(new Blob(chunks, { type: mime.split(";")[0] }));
    if (!hasSound(buf)) throw new Error("Esse trecho do vídeo está sem som.");
    return buf;
  })().finally(cleanup);
}
