"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { StickerView } from "@/components/sticker-view";
import { Button, Notice, Spinner } from "@/components/ui";
import { ACCEPT, decodeAudio, extFor, formatBytes, formatDuration, imageSize, normalizeMime, signedUrl, uploadWithProgress } from "@/lib/chat-media";
import { captureVideoAudio, exportSegment, hasSound, playSegment, recordClip } from "@/lib/sticker-audio";
import { DEFAULT_EDITS, exportImage, recordVideoSticker, renderSticker, type Edits } from "@/lib/sticker-render";
import { CATEGORY_LABEL, type ChatLimits, type StickerCategory, type StickerPack } from "@/lib/stickers";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { verifyUpload } from "../../actions";
import { invalidateLibrary } from "../../c/[id]/expressions";

type SourceKind = "image" | "gif" | "video";
type Src = { file: File; kind: SourceKind; url: string; width: number; height: number; duration: number };
type AudioSrc = { buffer: AudioBuffer; label: string; start: number; end: number; volume: number };
type Tab = "recorte" | "fundo" | "contorno" | "texto" | "emoji" | "som";

const QUICK_EMOJIS = ["😂", "🔥", "😍", "👏", "💜", "😎", "😭", "🤔", "👑", "🎉", "😡", "🙏"];

/**
 * Editor de figurinhas (RF-17): de uma foto, GIF ou vídeo; recorte, remover fundo de cor lisa,
 * contorno, texto, emoji e som (gravar, importar, ou tirar do próprio vídeo), com corte e volume.
 * Imagem/animação e áudio ficam em arquivos separados, ligados pela figurinha (RF-18).
 */
export function StickerEditor({
  meId,
  packs: initialPacks,
  canOfficial,
  limits,
  conversationId,
  initialPack,
  importPaths,
}: {
  meId: string;
  packs: StickerPack[];
  canOfficial: boolean;
  limits: ChatLimits;
  conversationId: string | null;
  initialPack: string | null;
  importPaths: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [src, setSrc] = useState<Src | null>(null);
  const [edits, setEdits] = useState<Edits>(DEFAULT_EDITS);
  const [tab, setTab] = useState<Tab>("recorte");
  const [trim, setTrim] = useState({ start: 0, length: 5 });
  const [audio, setAudio] = useState<AudioSrc | null>(null);
  const [recording, setRecording] = useState<{ stop: () => void; secs: number } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [packs, setPacks] = useState(initialPacks);
  const [pack, setPack] = useState<string>(initialPack ?? initialPacks.find((p) => p.mine)?.id ?? "");
  const [newPack, setNewPack] = useState("");
  const [newCategory, setNewCategory] = useState<StickerCategory>("USER");
  const [tags, setTags] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [loadingImport, setLoadingImport] = useState(importPaths.length > 0);

  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const stopPreview = useRef<(() => void) | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const side = limits.sticker_side;
  const maxSecs = limits.sticker_max_seconds;

  // ---------------------------------------------------------------- escolher a fonte

  const loadSource = async (file: File) => {
    const mime = normalizeMime(file);
    try {
      if (mime === "image/gif") {
        const d = await imageSize(file);
        if (file.size > limits.sticker_max_kb * 1024) throw new Error(`O GIF passa de ${limits.sticker_max_kb} KB. Use um vídeo curto no lugar.`);
        if (d.width > side || d.height > side) throw new Error(`O GIF passa de ${side}×${side} px. Use um vídeo curto: o editor reduz sozinho.`);
        setSrc({ file, kind: "gif", url: URL.createObjectURL(file), width: d.width, height: d.height, duration: 0 });
      } else if (mime.startsWith("image/")) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.src = url;
        await img.decode();
        image.current = img;
        setSrc({ file, kind: "image", url, width: img.naturalWidth, height: img.naturalHeight, duration: 0 });
      } else if (mime.startsWith("video/")) {
        const url = URL.createObjectURL(file);
        setSrc({ file, kind: "video", url, width: 0, height: 0, duration: 0 });
        setTrim({ start: 0, length: Math.min(5, maxSecs) });
      } else {
        throw new Error("Escolha uma foto (PNG, JPG, WebP), um GIF ou um vídeo.");
      }
      setEdits(DEFAULT_EDITS);
      setTab("recorte");
    } catch (e) {
      toast((e as Error).message, "erro");
    }
  };

  // Arquivos que chegaram pelo menu Compartilhar (WhatsApp e outros apps).
  useEffect(() => {
    if (!importPaths.length) return;
    let alive = true;
    void (async () => {
      const files: File[] = [];
      for (const p of importPaths.slice(0, 4)) {
        const url = await signedUrl("stickers", p);
        if (!url) continue;
        const res = await fetch(url).catch(() => null);
        if (!res?.ok) continue;
        const blob = await res.blob();
        files.push(new File([blob], p.split("/").pop() ?? "arquivo", { type: blob.type }));
      }
      // Os arquivos já estão no aparelho: a cópia temporária sai do servidor.
      void supabaseBrowser().storage.from("stickers").remove(importPaths);
      if (!alive) return;
      setLoadingImport(false);
      const visual = files.find((f) => /^(image|video)\//.test(f.type));
      const sound = files.find((f) => f.type.startsWith("audio/"));
      if (!visual) {
        setImportNote("Não chegou nenhuma imagem ou vídeo. Escolha o arquivo abaixo.");
        return;
      }
      await loadSource(visual);
      if (sound) {
        try {
          const buf = await decodeAudio(sound);
          setAudio({ buffer: buf, label: "Áudio recebido", start: 0, end: Math.min(buf.duration, maxSecs), volume: 1 });
          setImportNote("Imagem e áudio recebidos. Confira a prévia e salve.");
        } catch {
          setImportNote("O áudio recebido não pôde ser lido. Grave ou importe o áudio abaixo.");
        }
      } else if (visual.type.startsWith("video/")) {
        setImportNote("Chegou um vídeo. Se ele tiver som, use “Som → Do vídeo” para levar o áudio junto.");
      } else {
        setImportNote(
          "Chegou só a imagem: o áudio NÃO veio junto (o WhatsApp não envia o som das figurinhas para outros apps). Grave a voz, importe o áudio ou compartilhe o vídeo original.",
        );
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- desenhar a prévia

  useEffect(() => {
    const c = canvas.current;
    if (!c || !src) return;
    if (src.kind === "image" && image.current) {
      renderSticker(c, image.current, edits, side);
      return;
    }
    if (src.kind === "video") {
      const v = video.current;
      if (!v) return;
      let raf = 0;
      const loop = () => {
        if (v.readyState >= 2) {
          if (v.currentTime < trim.start || v.currentTime > trim.start + trim.length) v.currentTime = trim.start;
          renderSticker(c, v, edits, side, { allowBg: false, allowOutline: false });
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(raf);
    }
  }, [src, edits, side, trim]);

  useEffect(
    () => () => {
      stopPreview.current?.();
    },
    [],
  );

  const setE = (patch: Partial<Edits>) => setEdits((e) => ({ ...e, ...patch }));

  // Arrastar a prévia move o recorte.
  const onDown = (e: React.PointerEvent) => {
    if (!src || src.kind === "gif") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: edits.crop.x, cy: edits.crop.y };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const k = 2 / 260;
    setE({ crop: { ...edits.crop, x: clamp(d.cx - (e.clientX - d.x) * k), y: clamp(d.cy - (e.clientY - d.y) * k) } });
  };

  // ---------------------------------------------------------------- som

  const startRecord = async () => {
    try {
      const r = await recordClip(maxSecs, (secs) => setRecording((cur) => (cur ? { ...cur, secs } : cur)));
      setRecording({ stop: r.stop, secs: 0 });
      const blob = await r.result;
      setRecording(null);
      const buf = await decodeAudio(blob);
      setAudio({ buffer: buf, label: "Voz gravada", start: 0, end: Math.min(buf.duration, maxSecs), volume: 1 });
    } catch (e) {
      setRecording(null);
      toast((e as Error).message, "erro");
    }
  };

  const importAudio = async (file: File) => {
    try {
      const buf = await decodeAudio(file);
      setAudio({ buffer: buf, label: file.name, start: 0, end: Math.min(buf.duration, maxSecs), volume: 1 });
    } catch (e) {
      toast((e as Error).message, "erro");
    }
  };

  // Som do vídeo: no Android/PC dá para ler direto do arquivo (tentado assim que o vídeo é
  // escolhido). No iPhone isso falha com .MOV/MP4; aí o trecho toca escondido e o som é gravado.
  const [videoAudio, setVideoAudio] = useState<{ url: string; buf: AudioBuffer | null } | null>(null);
  const [extracting, setExtracting] = useState<number | null>(null);
  useEffect(() => {
    if (!src || src.kind !== "video" || src.file.size > 60 * 1024 * 1024) return;
    let alive = true;
    decodeAudio(src.file).then(
      (b) => alive && setVideoAudio({ url: src.url, buf: hasSound(b) ? b : null }),
      () => alive && setVideoAudio({ url: src.url, buf: null }),
    );
    return () => {
      alive = false;
    };
  }, [src]);

  const audioFromVideo = () => {
    if (!src || src.kind !== "video" || extracting !== null) return;
    const pre = videoAudio?.url === src.url ? videoAudio.buf : null;
    if (pre) {
      const start = Math.min(trim.start, Math.max(0, pre.duration - 0.5));
      setAudio({ buffer: pre, label: "Áudio do vídeo", start, end: Math.min(pre.duration, start + trim.length), volume: 1 });
      return;
    }
    // Precisa começar aqui, direto no toque (sem esperar nada antes).
    let job: Promise<AudioBuffer>;
    try {
      job = captureVideoAudio(src.url, trim.start, trim.length, (p) => setExtracting(p));
    } catch (e) {
      toast((e as Error).message, "erro");
      return;
    }
    setExtracting(0);
    job
      .then((buf) => setAudio({ buffer: buf, label: "Áudio do vídeo", start: 0, end: Math.min(buf.duration, maxSecs), volume: 1 }))
      .catch((e: Error) => toast(e.message || "Não deu para tirar o som deste vídeo.", "erro"))
      .finally(() => setExtracting(null));
  };

  const preview = () => {
    stopPreview.current?.();
    if (previewing) {
      setPreviewing(false);
      stopPreview.current = null;
      return;
    }
    if (video.current && src?.kind === "video") video.current.currentTime = trim.start;
    if (!audio) return;
    setPreviewing(true);
    stopPreview.current = playSegment(audio.buffer, audio.start, audio.end, audio.volume, () => setPreviewing(false));
  };

  // ---------------------------------------------------------------- salvar

  const ensurePack = async (): Promise<{ id: string; category: StickerCategory } | null> => {
    if (pack && pack !== "novo") {
      const p = packs.find((x) => x.id === pack);
      return p ? { id: p.id, category: p.category } : null;
    }
    if (!newPack.trim()) {
      toast("Dê um nome ao pacote novo.", "erro");
      return null;
    }
    const { data, error } = await supabaseBrowser().rpc("create_sticker_pack", { p_name: newPack.trim(), p_category: newCategory });
    if (error) {
      toast(errorMessage(error), "erro");
      return null;
    }
    const created: StickerPack = { id: data as string, name: newPack.trim(), category: newCategory, mine: newCategory === "USER", position: 0, size: 0, stickers: [] };
    setPacks((p) => [...p, created]);
    setPack(created.id);
    setNewPack("");
    return { id: created.id, category: newCategory };
  };

  const save = async (andSend: boolean) => {
    if (!src || status) return;
    const target = await ensurePack();
    if (!target) return;
    const folder = target.category === "USER" ? meId : "oficial";
    try {
      // 1. imagem/animação
      setStatus("Montando a figurinha…");
      let img: Blob;
      let imgMime: string;
      let durationMs: number | null = null;
      if (src.kind === "gif") {
        img = src.file;
        imgMime = "image/gif";
      } else if (src.kind === "image") {
        const c = document.createElement("canvas");
        renderSticker(c, image.current!, edits, side);
        img = await exportImage(c, limits.sticker_max_kb * 1024);
        imgMime = img.type;
      } else {
        const r = await recordVideoSticker(video.current!, edits, side, trim.start, trim.length, limits.sticker_max_kb * 1024, (p) =>
          setStatus(`Gravando a animação… ${Math.round(p * 100)}%`),
        );
        img = r.blob;
        imgMime = r.mime;
        durationMs = r.durationMs;
      }
      // 2. áudio
      let aud: { blob: Blob; mime: string; ms: number } | null = null;
      if (audio) {
        setStatus("Preparando o som…");
        aud = await exportSegment(audio.buffer, audio.start, audio.end, audio.volume, (p) => setStatus(`Preparando o som… ${Math.round(p * 100)}%`));
        if (aud.blob.size > limits.sticker_audio_max_kb * 1024) throw new Error(`O som passou de ${limits.sticker_audio_max_kb} KB. Use um trecho menor.`);
      }
      // 3. subir e conferir no servidor
      setStatus("Enviando…");
      const imgPath = `${folder}/${crypto.randomUUID()}.${extFor(imgMime)}`;
      await uploadWithProgress("stickers", imgPath, img, imgMime, (p) => setStatus(`Enviando imagem… ${Math.round(p * 100)}%`));
      const v1 = await verifyUpload("stickers", imgPath, ["image", "gif", "video"]);
      if (v1.error) throw new Error(v1.error);
      let audPath: string | null = null;
      if (aud) {
        audPath = `${folder}/${crypto.randomUUID()}.${extFor(aud.mime)}`;
        await uploadWithProgress("stickers", audPath, aud.blob, aud.mime, (p) => setStatus(`Enviando som… ${Math.round(p * 100)}%`));
        const v2 = await verifyUpload("stickers", audPath, ["audio"]);
        if (v2.error) throw new Error(v2.error);
      }
      // 4. gravar a figurinha
      const dimsOut = src.kind === "gif" ? { width: src.width, height: src.height } : { width: side, height: side };
      const { data, error } = await supabaseBrowser().rpc("create_sticker", {
        p_pack: target.id,
        p_image: imgPath,
        p_audio: audPath,
        p_meta: { ...dimsOut, duration_ms: durationMs, audio_ms: aud?.ms ?? null, emojis: tags.trim() || null, animated: src.kind !== "image" },
      });
      if (error) throw new Error(errorMessage(error));
      invalidateLibrary();
      const sticker = data as { id: string };
      if (andSend && conversationId) {
        setStatus("Mandando na conversa…");
        const { error: e2 } = await supabaseBrowser().rpc("send_sticker", { p_conv: conversationId, p_client_id: crypto.randomUUID(), p_sticker: sticker.id });
        if (e2) throw new Error(errorMessage(e2));
        router.push(`/social/chat/c/${conversationId}`);
        return;
      }
      toast("Figurinha salva!");
      setStatus(null);
      setSrc(null);
      setAudio(null);
      setTags("");
      router.refresh();
    } catch (e) {
      setStatus(null);
      toast((e as Error).message || "Não deu para salvar.", "erro");
    }
  };

  // ---------------------------------------------------------------- tela

  const myPacks = packs.filter((p) => p.mine);
  const officialPacks = canOfficial ? packs.filter((p) => p.category !== "USER") : [];
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "recorte", label: "Recorte", show: src?.kind !== "gif" },
    { id: "fundo", label: "Fundo", show: src?.kind === "image" },
    { id: "contorno", label: "Contorno", show: src?.kind === "image" },
    { id: "texto", label: "Texto", show: src?.kind !== "gif" },
    { id: "emoji", label: "Emoji", show: src?.kind !== "gif" },
    { id: "som", label: "🔊 Som", show: true },
  ];
  const shownTab = tabs.find((t) => t.id === tab && t.show) ? tab : "som";

  if (loadingImport) {
    return (
      <span className="flex items-center justify-center gap-2 py-10 text-texto-2">
        <Spinner /> Abrindo o que você compartilhou…
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {importNote ? <Notice tone={importNote.includes("NÃO") || importNote.includes("não") ? "warn" : "info"}>{importNote}</Notice> : null}
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT.stickerSource}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void loadSource(f);
        }}
      />
      <input
        ref={audioInput}
        type="file"
        accept={ACCEPT.audio}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importAudio(f);
        }}
      />

      {!src ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-uva p-5 text-center">
          <span className="text-5xl" aria-hidden>🃏</span>
          <p className="text-texto-2">Escolha uma foto, um GIF ou um vídeo curto. Depois dá para recortar, escrever, pôr emoji e som.</p>
          <Button onClick={() => fileInput.current?.click()}>Escolher foto, GIF ou vídeo</Button>
          <p className="text-xs text-texto-3">
            {side}×{side} px · imagem até {limits.sticker_max_kb} KB · som e animação até {maxSecs} s
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col items-center gap-2">
            <div
              className="relative overflow-hidden rounded-2xl"
              style={{
                width: 260,
                height: 260,
                backgroundImage: "conic-gradient(#2a1d4d 25%, #1d1438 0 50%, #2a1d4d 0 75%, #1d1438 0)",
                backgroundSize: "24px 24px",
                touchAction: "none",
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              {src.kind === "gif" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src.url} alt="Prévia" className="size-full object-contain" />
              ) : (
                <canvas ref={canvas} width={side} height={side} className="size-full" aria-label="Prévia da figurinha" />
              )}
              {src.kind === "video" ? (
                <video
                  ref={video}
                  src={src.url}
                  muted
                  loop
                  autoPlay
                  playsInline
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    const d = el.duration;
                    const w = el.videoWidth;
                    const h = el.videoHeight;
                    setSrc((s) => (s ? { ...s, duration: Number.isFinite(d) ? d : 0, width: w, height: h } : s));
                  }}
                  className="pointer-events-none absolute size-px opacity-0"
                />
              ) : null}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => fileInput.current?.click()} className="text-sm font-bold text-lilas">
                Trocar arquivo
              </button>
              {src.kind !== "gif" ? <span className="text-xs text-texto-3">Arraste a prévia para ajustar</span> : null}
            </div>
          </div>

          <nav aria-label="Ferramentas" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {tabs
              .filter((t) => t.show)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={shownTab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`h-9 shrink-0 rounded-full px-4 text-sm font-bold ${shownTab === t.id ? "bg-roxo text-white" : "bg-uva text-texto-2"}`}
                >
                  {t.label}
                </button>
              ))}
          </nav>

          <div className="flex flex-col gap-3 rounded-2xl bg-uva p-4">
            {shownTab === "recorte" ? (
              <>
                <Range label={`Zoom ${edits.crop.zoom.toFixed(1)}x`} min={1} max={4} step={0.05} value={edits.crop.zoom} onChange={(v) => setE({ crop: { ...edits.crop, zoom: v } })} />
                {src.kind === "video" ? (
                  <>
                    <Range
                      label={`Começa em ${formatDuration(trim.start)}`}
                      min={0}
                      max={Math.max(0, src.duration - 0.5)}
                      step={0.1}
                      value={trim.start}
                      onChange={(v) => setTrim((t) => ({ ...t, start: v }))}
                    />
                    <Range
                      label={`Duração ${trim.length.toFixed(1).replace(".", ",")} s (máx. ${maxSecs} s)`}
                      min={0.5}
                      max={Math.max(0.5, Math.min(maxSecs, src.duration - trim.start))}
                      step={0.1}
                      value={trim.length}
                      onChange={(v) => setTrim((t) => ({ ...t, length: v }))}
                    />
                  </>
                ) : null}
              </>
            ) : null}
            {shownTab === "fundo" ? (
              <>
                <Toggle label="Remover fundo de cor lisa" checked={edits.removeBg} onChange={(c) => setE({ removeBg: c })} />
                {edits.removeBg ? <Range label={`Tolerância ${edits.tolerance}`} min={5} max={70} step={1} value={edits.tolerance} onChange={(v) => setE({ tolerance: v })} /> : null}
                <p className="text-xs text-texto-3">
                  Funciona com fundos de uma cor só (parede, tela verde, fundo branco). Fundos complexos não são removidos automaticamente.
                </p>
              </>
            ) : null}
            {shownTab === "contorno" ? (
              <>
                <Toggle label="Contorno" checked={edits.outline} onChange={(c) => setE({ outline: c })} />
                {edits.outline ? (
                  <>
                    <Range label={`Espessura ${edits.outlineWidth}`} min={3} max={28} step={1} value={edits.outlineWidth} onChange={(v) => setE({ outlineWidth: v })} />
                    <ColorRow value={edits.outlineColor} onChange={(c) => setE({ outlineColor: c })} />
                  </>
                ) : null}
              </>
            ) : null}
            {shownTab === "texto" ? (
              <>
                <input
                  value={edits.text}
                  onChange={(e) => setE({ text: e.target.value.slice(0, 40) })}
                  placeholder="Texto da figurinha"
                  aria-label="Texto da figurinha"
                  className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
                />
                <div className="flex gap-2">
                  {(["top", "bottom"] as const).map((p) => (
                    <button key={p} type="button" aria-pressed={edits.textPos === p} onClick={() => setE({ textPos: p })} className={`h-9 flex-1 rounded-full text-sm font-bold ${edits.textPos === p ? "bg-lilas text-tinta" : "bg-uva-clara"}`}>
                      {p === "top" ? "Em cima" : "Embaixo"}
                    </button>
                  ))}
                </div>
                <ColorRow value={edits.textColor} onChange={(c) => setE({ textColor: c })} />
              </>
            ) : null}
            {shownTab === "emoji" ? (
              <>
                <div className="grid grid-cols-6 gap-1">
                  {QUICK_EMOJIS.map((em) => (
                    <button key={em} type="button" aria-pressed={edits.emoji === em} onClick={() => setE({ emoji: edits.emoji === em ? "" : em })} className={`h-11 rounded-xl text-2xl ${edits.emoji === em ? "bg-roxo" : "bg-uva-clara"}`}>
                      {em}
                    </button>
                  ))}
                </div>
                {edits.emoji ? (
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ["tl", "↖"],
                        ["tr", "↗"],
                        ["bl", "↙"],
                        ["br", "↘"],
                      ] as const
                    ).map(([c, icon]) => (
                      <button key={c} type="button" aria-label={`Canto ${icon}`} aria-pressed={edits.emojiCorner === c} onClick={() => setE({ emojiCorner: c })} className={`h-9 rounded-full ${edits.emojiCorner === c ? "bg-lilas text-tinta" : "bg-uva-clara"}`}>
                        {icon}
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
            {shownTab === "som" ? (
              <>
                {recording ? (
                  <div className="flex items-center gap-3">
                    <span className="size-3 animate-pulse rounded-full bg-coral" aria-hidden />
                    <span className="flex-1">Gravando… {formatDuration(recording.secs)} / {formatDuration(maxSecs)}</span>
                    <Button size="md" onClick={recording.stop}>Parar</Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" onClick={() => void startRecord()} className="flex flex-col items-center gap-1 rounded-xl bg-uva-clara py-3 text-xs">
                      <span className="text-xl">🎙️</span>Gravar voz
                    </button>
                    <button type="button" onClick={() => audioInput.current?.click()} className="flex flex-col items-center gap-1 rounded-xl bg-uva-clara py-3 text-xs">
                      <span className="text-xl">🎵</span>Importar áudio
                    </button>
                    <button
                      type="button"
                      disabled={src.kind !== "video" || extracting !== null}
                      onClick={audioFromVideo}
                      className="flex flex-col items-center gap-1 rounded-xl bg-uva-clara py-3 text-xs disabled:opacity-40"
                    >
                      <span className="text-xl">🎬</span>
                      {extracting !== null ? `Tirando o som… ${Math.round(extracting * 100)}%` : "Do vídeo"}
                    </button>
                  </div>
                )}
                {audio ? (
                  <div className="flex flex-col gap-2 rounded-xl bg-uva-clara p-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <strong className="truncate">🔊 {audio.label}</strong>
                      <button type="button" onClick={() => { stopPreview.current?.(); setPreviewing(false); setAudio(null); }} className="text-coral">
                        Tirar som
                      </button>
                    </div>
                    <Range
                      label={`Início ${audio.start.toFixed(1).replace(".", ",")} s`}
                      min={0}
                      max={Math.max(0, audio.buffer.duration - 0.2)}
                      step={0.1}
                      value={audio.start}
                      onChange={(v) => setAudio({ ...audio, start: v, end: Math.min(audio.buffer.duration, Math.max(v + 0.2, Math.min(audio.end, v + maxSecs))) })}
                    />
                    <Range
                      label={`Fim ${audio.end.toFixed(1).replace(".", ",")} s · trecho de ${(audio.end - audio.start).toFixed(1).replace(".", ",")} s`}
                      min={audio.start + 0.2}
                      max={Math.min(audio.buffer.duration, audio.start + maxSecs)}
                      step={0.1}
                      value={audio.end}
                      onChange={(v) => setAudio({ ...audio, end: v })}
                    />
                    <Range label={`Volume ${Math.round(audio.volume * 100)}%`} min={0.1} max={2} step={0.05} value={audio.volume} onChange={(v) => setAudio({ ...audio, volume: v })} />
                    <Button size="md" variant="fantasma" onClick={preview}>
                      {previewing ? "⏹ Parar prévia" : "▶ Ouvir com a figurinha"}
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-texto-3">Opcional. A figurinha sonora mostra um 🔊 e só toca quando alguém toca nela.</p>
                )}
              </>
            ) : null}
          </div>

          <section className="flex flex-col gap-3 rounded-2xl bg-uva p-4">
            <h2 className="font-bold">Salvar</h2>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-texto-2">Pacote</span>
              <select
                value={pack || "novo"}
                onChange={(e) => setPack(e.target.value)}
                className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto focus:border-lilas focus:outline-none"
              >
                {myPacks.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.stickers.length}/{limits.pack_max_stickers} · {formatBytes(p.size)})
                  </option>
                ))}
                {officialPacks.map((p) => (
                  <option key={p.id} value={p.id}>
                    {CATEGORY_LABEL[p.category]} · {p.name}
                  </option>
                ))}
                <option value="novo">＋ Novo pacote</option>
              </select>
            </label>
            {!pack || pack === "novo" ? (
              <div className="flex flex-col gap-2">
                <input
                  value={newPack}
                  onChange={(e) => setNewPack(e.target.value.slice(0, 40))}
                  placeholder="Nome do pacote novo"
                  aria-label="Nome do pacote novo"
                  className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
                />
                {canOfficial ? (
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as StickerCategory)}
                    aria-label="Tipo do pacote"
                    className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto"
                  >
                    {(Object.keys(CATEGORY_LABEL) as StickerCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {c === "USER" ? "Meu pacote (só eu vejo)" : `${CATEGORY_LABEL[c]} (oficial, todos veem)`}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            ) : null}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-texto-2">Emojis para achar na busca (opcional)</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value.slice(0, 16))}
                placeholder="😂🔥"
                className="h-11 rounded-xl border border-borda bg-uva-clara px-3 text-[16px] text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
              />
            </label>
            {status ? (
              <p className="flex items-center gap-2 text-sm text-texto-2" aria-live="polite">
                <Spinner /> {status}
              </p>
            ) : null}
            <div className="flex flex-col gap-2">
              {conversationId ? (
                <Button onClick={() => void save(true)} disabled={!!status}>
                  Salvar e enviar na conversa
                </Button>
              ) : null}
              <Button variant={conversationId ? "fantasma" : "primario"} onClick={() => void save(false)} disabled={!!status}>
                Salvar no pacote
              </Button>
            </div>
          </section>

          {src.kind === "gif" ? (
            <div className="flex flex-col items-center gap-1 text-xs text-texto-3">
              <StickerView s={{ image: "", image_mime: "image/gif", has_audio: false }} localImage={src.url} size={96} soundControl={false} />
              GIFs entram como estão (sem recorte ou texto). Para editar, use um vídeo.
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

function Range({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-texto-2">{label}</span>
      <input type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => onChange(Number(e.target.value))} className="accent-[#8b5cf6]" />
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-[#8b5cf6]" />
    </label>
  );
}

const COLORS = ["#ffffff", "#000000", "#F5C542", "#2CD3C4", "#B28CFF", "#FF6B6B"];

function ColorRow({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label="Cor">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Cor ${c}`}
          onClick={() => onChange(c)}
          className={`size-9 rounded-full border-2 ${value === c ? "border-lilas" : "border-transparent"}`}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}
