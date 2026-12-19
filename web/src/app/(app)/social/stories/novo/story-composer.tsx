"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, Field, inputClass, Notice } from "@/components/ui";
import { MusicPicker, MusicTag } from "@/components/music";
import { compressImageWithSize } from "@/lib/image";
import { STORY_MUSIC_SECONDS } from "@/lib/music";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Music } from "@/lib/types";

/** Story: uma foto (com música, se quiser) que some em 24 horas. Quem viu, só o autor sabe. */
export function StoryComposer({ meId }: { meId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [friendsOnly, setFriendsOnly] = useState(false);
  const [music, setMusic] = useState<Music | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pick = (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const publish = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const supabase = supabaseBrowser();
    const id = crypto.randomUUID();
    let path: string | null = null;
    try {
      const { file: small, width, height } = await compressImageWithSize(file, 1080, 0.82);
      path = `${meId}/${id}.${small.type === "image/webp" ? "webp" : "jpg"}`;
      const { error: upErr } = await supabase.storage.from("stories").upload(path, small, { contentType: small.type });
      if (upErr) {
        path = null;
        throw upErr;
      }
      const { error: e2 } = await supabase.rpc("create_story", {
        p_id: id,
        p_path: path,
        p_width: width,
        p_height: height,
        p_caption: caption,
        p_visibility: friendsOnly ? "FRIENDS" : "ALL",
        ...(music ? { p_music: music } : {}),
      });
      if (e2) throw e2;
      toast("Story publicado! Some em 24 horas.");
      router.push("/social");
      router.refresh();
    } catch (e) {
      if (path) await supabase.storage.from("stories").remove([path]);
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="relative mx-auto flex aspect-[9/16] w-full max-w-[280px] flex-col items-center justify-center gap-2 overflow-hidden rounded-3xl border-2 border-dashed border-borda bg-uva text-texto-2"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Prévia do story" className="absolute inset-0 size-full object-cover" />
        ) : null}
        {preview && music ? (
          <span className="absolute inset-x-3 top-3 flex justify-center">
            <MusicTag music={music} />
          </span>
        ) : null}
        {preview ? null : (
          <>
            <span className="text-4xl" aria-hidden>📸</span>
            <span className="font-bold">Escolher foto</span>
          </>
        )}
      </button>
      {preview ? (
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="self-center text-sm font-bold">
          Trocar foto
        </button>
      ) : null}

      <Field label={`Texto (${caption.length}/200)`}>
        <input value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} placeholder="Opcional" className={inputClass} />
      </Field>

      <MusicPicker value={music} onChange={setMusic} seconds={STORY_MUSIC_SECONDS} disabled={busy} />

      <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-uva px-3">
        <span>Só para amigos</span>
        <input type="checkbox" role="switch" checked={friendsOnly} onChange={(e) => setFriendsOnly(e.target.checked)} className="size-5 accent-roxo" />
      </label>

      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button loading={busy} disabled={!file} onClick={publish}>
        {busy ? "Publicando…" : "Publicar story"}
      </Button>
    </div>
  );
}
