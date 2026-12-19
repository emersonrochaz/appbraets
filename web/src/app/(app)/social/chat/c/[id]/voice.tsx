"use client";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/overlay";
import { audioContext, formatDuration, recorderMime, stopAllPlayback } from "@/lib/chat-media";
import { VoicePlayer } from "./media";

const CANCEL_DX = -90;
const LOCK_DY = -70;
const MIN_SECONDS = 0.8;
const clock = () => Date.now();

export type VoiceResult = { blob: Blob; mime: string; duration: number; waveform: number[] };

type Phase = "idle" | "starting" | "holding" | "locked" | "preview";

/**
 * Mensagem de voz (RF-11): segurar o microfone grava; arrastar para a esquerda cancela; para
 * cima trava (mãos livres). Travado, dá para parar e ouvir antes de mandar. A permissão do
 * microfone só é pedida no primeiro toque. Se o app for para o fundo ou o microfone cair,
 * a gravação para e vai para a prévia (nunca é enviada sozinha).
 */
export function VoiceRecorder({ maxSeconds, onSend, onActive }: { maxSeconds: number; onSend: (v: VoiceResult) => void; onActive: (active: boolean) => void }) {
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const [levels, setLevels] = useState<number[]>([]);
  const [preview, setPreview] = useState<(VoiceResult & { url: string }) | null>(null);

  const phaseRef = useRef<Phase>("idle");
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const samples = useRef<number[]>([]);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const released = useRef(false);
  const raf = useRef(0);
  const finish = useRef<"send" | "preview" | "cancel">("cancel");

  const setP = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
    onActive(p !== "idle");
  };

  const cleanup = () => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    rec.current = null;
  };


  const start = async () => {
    if (phaseRef.current !== "idle") return;
    const mime = recorderMime();
    if (!mime || !navigator.mediaDevices?.getUserMedia) {
      toast("Este navegador não grava áudio. Atualize o app ou use outro navegador.", "erro");
      return;
    }
    stopAllPlayback();
    released.current = false;
    setP("starting");
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setP("idle");
      toast("Libere o microfone para o Braets nas configurações do celular para gravar áudio.", "erro");
      return;
    }
    stream.current = s;
    chunks.current = [];
    samples.current = [];
    const r = new MediaRecorder(s, { mimeType: mime, audioBitsPerSecond: 32000 });
    rec.current = r;
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const duration = (clock() - startedAt.current) / 1000;
      const blob = new Blob(chunks.current, { type: mime.split(";")[0] });
      const waveform = downsample(samples.current, 48);
      cleanup();
      const what = finish.current;
      if (what === "cancel" || !blob.size) return setP("idle");
      if (duration < MIN_SECONDS && what === "send") {
        toast("Segure o microfone enquanto fala.");
        return setP("idle");
      }
      const result = { blob, mime: mime.split(";")[0], duration, waveform };
      if (what === "send") {
        setP("idle");
        onSend(result);
      } else {
        setPreview({ ...result, url: URL.createObjectURL(blob) });
        setP("preview");
      }
    };
    s.getAudioTracks()[0]?.addEventListener("ended", () => stop("preview"));
    // Nível do microfone (para as ondas ao vivo e as da mensagem).
    try {
      const ctx = audioContext();
      void ctx.resume();
      const src = ctx.createMediaStreamSource(s);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      let lastPush = 0;
      const tick = (t: number) => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(sum / buf.length);
        if (t - lastPush > 90) {
          lastPush = t;
          samples.current.push(rms);
          setLevels((l) => [...l.slice(-39), Math.min(100, Math.round(rms * 300))]);
          const secs = (clock() - startedAt.current) / 1000;
          setElapsed(secs);
          if (secs >= maxSeconds) {
            toast(`Chegou ao limite de ${Math.round(maxSeconds / 60)} min.`);
            stop("preview");
            return;
          }
        }
        raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    } catch {
      // sem medidor: grava do mesmo jeito
    }
    startedAt.current = clock();
    r.start(250);
    setElapsed(0);
    setLevels([]);
    // Soltou o dedo enquanto o celular pedia permissão: fica travado para não perder a gravação.
    setP(released.current ? "locked" : "holding");
  };

  const stop = (what: "send" | "preview" | "cancel") => {
    finish.current = what;
    const r = rec.current;
    if (r && r.state !== "inactive") r.stop();
    else if (what === "cancel") {
      cleanup();
      setP("idle");
    }
  };

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && (phaseRef.current === "holding" || phaseRef.current === "locked")) stop("preview");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      if (rec.current && rec.current.state !== "inactive") {
        finish.current = "cancel";
        rec.current.stop();
      }
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const discardPreview = () => {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
    setP("idle");
  };

  // ---------------------------------------------------------------- gestos do botão

  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (phaseRef.current !== "idle") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY };
    setDrag({ dx: 0, dy: 0 });
    void start();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!origin.current || phaseRef.current !== "holding") return;
    const dx = Math.min(0, e.clientX - origin.current.x);
    const dy = Math.min(0, e.clientY - origin.current.y);
    setDrag({ dx, dy });
    if (dx < CANCEL_DX) {
      origin.current = null;
      navigator.vibrate?.(20);
      stop("cancel");
    } else if (dy < LOCK_DY) {
      origin.current = null;
      navigator.vibrate?.(10);
      setDrag({ dx: 0, dy: 0 });
      setP("locked");
    }
  };
  const onUp = () => {
    released.current = true;
    if (!origin.current) return;
    origin.current = null;
    setDrag({ dx: 0, dy: 0 });
    if (phaseRef.current === "holding") stop("send");
  };

  if (phase === "preview" && preview) {
    return (
      <div className="flex flex-1 items-center gap-2 rounded-[22px] bg-uva-clara px-2 py-1">
        <button type="button" onClick={discardPreview} aria-label="Apagar gravação" className="flex size-10 shrink-0 items-center justify-center text-xl">
          🗑️
        </button>
        <div className="min-w-0 flex-1">
          <VoicePlayer meta={{ duration: preview.duration, waveform: preview.waveform }} localUrl={preview.url} />
        </div>
        <button
          type="button"
          onClick={() => {
            const { url, ...v } = preview;
            setPreview(null);
            setP("idle");
            onSend(v);
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
          }}
          aria-label="Enviar mensagem de voz"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-roxo text-white"
        >
          <SendIcon />
        </button>
      </div>
    );
  }

  const recording = phase === "holding" || phase === "locked" || phase === "starting";
  return (
    <>
      {recording ? (
        <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[22px] bg-uva-clara px-3" aria-live="polite">
          <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-coral" aria-hidden />
          <span className="w-11 shrink-0 text-sm tabular-nums">{formatDuration(elapsed)}</span>
          {phase === "locked" ? (
            <>
              <span className="flex h-6 min-w-0 flex-1 items-center gap-[2px] overflow-hidden" aria-hidden>
                {levels.map((v, i) => (
                  <span key={i} className="w-[3px] shrink-0 rounded-full bg-lilas" style={{ height: `${Math.max(10, v)}%` }} />
                ))}
              </span>
              <button type="button" onClick={() => stop("cancel")} aria-label="Cancelar gravação" className="flex size-9 shrink-0 items-center justify-center text-lg">
                🗑️
              </button>
              <button type="button" onClick={() => stop("preview")} aria-label="Parar e ouvir" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-coral/90 text-white">
                ■
              </button>
            </>
          ) : (
            <span className="min-w-0 flex-1 truncate text-sm text-texto-2" style={{ transform: `translateX(${drag.dx}px)`, opacity: 1 + drag.dx / 200 }}>
              ‹ Deslize para cancelar
            </span>
          )}
        </div>
      ) : null}
      {phase === "locked" ? (
        <button type="button" onClick={() => stop("send")} aria-label="Enviar mensagem de voz" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-roxo text-white">
          <SendIcon />
        </button>
      ) : (
        <span className="relative shrink-0">
          {phase === "holding" ? (
            <span
              aria-hidden
              className="absolute bottom-14 left-1/2 flex h-20 w-10 -translate-x-1/2 flex-col items-center justify-start gap-1 rounded-full bg-uva-clara pt-2 text-sm"
              style={{ transform: `translate(-50%, ${Math.max(drag.dy, LOCK_DY) / 2}px)` }}
            >
              🔒<span className="text-xs">⌃</span>
            </span>
          ) : null}
          <button
            type="button"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              // Teclado: Enter/Espaço começa travado; o envio fica no botão ao lado.
              if ((e.key === "Enter" || e.key === " ") && phaseRef.current === "idle") {
                e.preventDefault();
                released.current = true;
                void start();
              }
            }}
            aria-label="Segure para gravar áudio"
            style={{ touchAction: "none", WebkitTouchCallout: "none", transform: phase === "holding" ? `translate(${drag.dx / 3}px, ${drag.dy / 3}px) scale(1.25)` : undefined }}
            className={`flex size-11 select-none items-center justify-center rounded-full text-white transition-transform ${phase === "holding" ? "bg-coral" : "bg-roxo"}`}
          >
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
        </span>
      )}
    </>
  );
}

export function SendIcon() {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <path d="M3.4 20.4l17.45-7.48a1 1 0 0 0 0-1.84L3.4 3.6a.99.99 0 0 0-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z" />
    </svg>
  );
}

function downsample(values: number[], n: number): number[] {
  if (!values.length) return [];
  const step = values.length / n;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const slice = values.slice(Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step)));
    out.push(slice.length ? Math.max(...slice) : 0);
  }
  const max = Math.max(...out, 0.0001);
  return out.map((v) => Math.round((v / max) * 100));
}
