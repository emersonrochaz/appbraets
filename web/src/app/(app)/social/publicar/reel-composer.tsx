"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MusicPicker } from "@/components/music";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, Field, inputClass, Notice, textareaClass } from "@/components/ui";
import { extFor, formatBytes, formatDuration, normalizeMime, uploadWithProgress, videoInfo } from "@/lib/chat-media";
import { MUSIC_PREVIEW_SECONDS } from "@/lib/music";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { VISIBILITY_LABEL, type Music, type PostVisibility, type PublicUser } from "@/lib/types";
import { TagPicker } from "./composer";

export const REEL_MAX_SECONDS = 60;
export const REEL_MAX_BYTES = 50 * 1024 * 1024;
const TYPES = ["video/mp4", "video/quicktime", "video/webm"];

type Picked = { file: File; mime: string; url: string; width: number; height: number; duration: number; poster: Blob | null };

/** Novo reel: um vídeo em pé de até 60 s (50 MB), legenda, marcações, música e quem pode ver. */
export function ReelComposer({ meId }: { meId: string }) {
  const [video, setVideo] = useState<Picked | null>(null);
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<PostVisibility>("ALL");
  const [tags, setTags] = useState<PublicUser[]>([]);
  const [music, setMusic] = useState<Music | null>(null);
  const [muteOriginal, setMuteOriginal] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  useEffect(() => () => {
    if (video) URL.revokeObjectURL(video.url);
  }, [video]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const mime = normalizeMime(file);
    if (!TYPES.includes(mime)) return setError("Escolha um vídeo MP4, MOV ou WEBM.");
    if (file.size > REEL_MAX_BYTES) return setError(`O vídeo tem ${formatBytes(file.size)}. O limite é 50 MB.`);
    setChecking(true);
    try {
      const info = await videoInfo(file);
      if (info.duration > REEL_MAX_SECONDS + 0.5) {
        setChecking(false);
        return setError(`O vídeo tem ${formatDuration(info.duration)}. Reels podem ter até 1 minuto: corte no celular e tente de novo.`);
      }
      setVideo({ file, mime, url: URL.createObjectURL(file), ...info });
    } catch (e) {
      setError(errorMessage(e));
    }
    setChecking(false);
  };

  const publish = async () => {
    if (!video) return setError("Escolha um vídeo.");
    setError(null);
    const supabase = supabaseBrowser();
    const id = crypto.randomUUID();
    const path = `${meId}/${id}/video.${extFor(video.mime)}`;
    const poster = video.poster ? `${meId}/${id}/capa.jpg` : null;
    const sent: { bucket: "posts" | "reels"; path: string }[] = [];
    try {
      if (poster && video.poster) {
        setProgress("Enviando a capa…");
        const { error: e1 } = await supabase.storage.from("posts").upload(poster, video.poster, { contentType: "image/jpeg" });
        if (e1) throw e1;
        sent.push({ bucket: "posts", path: poster });
      }
      setProgress("Enviando o vídeo… 0%");
      await uploadWithProgress("reels", path, video.file, video.mime, (p) => setProgress(`Enviando o vídeo… ${Math.round(p * 100)}%`));
      sent.push({ bucket: "reels", path });
      setProgress("Publicando…");
      const { error: e2 } = await supabase.rpc("create_reel", {
        p_id: id,
        p_caption: caption,
        p_visibility: visibility,
        p_video: { path, poster, width: video.width, height: video.height, duration: Math.round(video.duration * 10) / 10 },
        p_tags: tags.map((t) => t.id),
        p_music: music,
        p_video_muted: !!music && muteOriginal,
      });
      if (e2) throw e2;
      toast("Reel publicado!");
      router.push(`/social/reels?id=${id}`);
      router.refresh();
    } catch (e) {
      // Não deixa arquivos soltos no armazenamento se a publicação falhou.
      for (const f of sent) await supabase.storage.from(f.bucket).remove([f.path]);
      const msg = errorMessage(e);
      setError(/conversa/.test(msg) ? "Não deu para enviar o vídeo. Tente de novo." : msg);
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const portrait = video ? video.height >= video.width : true;

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={input}
        type="file"
        accept={TYPES.join(",")}
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {video ? (
        <div className="flex flex-col items-center gap-2">
          <video
            src={video.url}
            controls
            playsInline
            muted={!!music && muteOriginal}
            className={`max-h-[60vh] rounded-3xl bg-black ${portrait ? "aspect-[9/16] w-full max-w-[280px] object-cover" : "w-full"}`}
          />
          <span className="text-sm text-texto-3">
            {formatDuration(video.duration)} · {formatBytes(video.file.size)}
            {!portrait ? " · vídeo deitado (fica com faixas na tela de reels)" : ""}
          </span>
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="text-sm font-bold">
            Trocar vídeo
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={checking}
          onClick={() => input.current?.click()}
          className="mx-auto flex aspect-[9/16] w-full max-w-[280px] flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-borda bg-uva px-4 text-center text-texto-2"
        >
          <span className="text-4xl" aria-hidden>🎬</span>
          <span className="font-bold">{checking ? "Conferindo o vídeo…" : "Escolher vídeo"}</span>
          <span className="text-sm text-texto-3">Até 1 minuto e 50 MB. De preferência em pé.</span>
        </button>
      )}

      <MusicPicker value={music} onChange={setMusic} seconds={Math.min(MUSIC_PREVIEW_SECONDS, Math.ceil(video?.duration ?? MUSIC_PREVIEW_SECONDS))} disabled={busy} />
      {music ? (
        <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-uva px-3">
          <span>Tirar o som original do vídeo</span>
          <input type="checkbox" role="switch" checked={muteOriginal} onChange={(e) => setMuteOriginal(e.target.checked)} className="size-5 accent-roxo" />
        </label>
      ) : null}

      <Field label={`Legenda (${caption.length}/1000)`}>
        <textarea value={caption} maxLength={1000} onChange={(e) => setCaption(e.target.value)} placeholder="Escreva uma legenda" className={textareaClass} />
      </Field>

      <TagPicker meId={meId} value={tags} onChange={setTags} />

      <Field label="Quem pode ver">
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as PostVisibility)} className={inputClass}>
          {(["ALL", "FRIENDS", "ME"] as PostVisibility[]).map((v) => (
            <option key={v} value={v}>
              {VISIBILITY_LABEL[v]}
            </option>
          ))}
        </select>
      </Field>

      <p className="text-sm text-texto-3">
        O vídeo vai como está (sem cortar nem comprimir). A música é a prévia oficial de 30 s e repete se o vídeo for mais longo. Para poupar
        espaço, quem tem mais de 30 publicações perde as mais antigas depois de 30 dias (as fixadas ficam).
      </p>

      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button loading={busy} disabled={!video || checking} onClick={publish}>
        {progress ?? "Publicar reel"}
      </Button>
    </div>
  );
}
