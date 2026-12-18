"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, Field, inputClass, Notice } from "@/components/ui";
import { compressImageWithSize } from "@/lib/image";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { HIGHLIGHT_SUGGESTIONS } from "@/lib/types";

type Picked = { key: string; file: File; preview: string };
const MAX = 10;

export function HighlightComposer({ meId, existing }: { meId: string; existing: { id: string; title: string } | null }) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const toast = useToast();

  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const room = MAX - photos.length;
    if (list.length > room) toast(`Dá para mandar até ${MAX} fotos de cada vez.`, "erro");
    const items = list.slice(0, room).map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return { key: crypto.randomUUID(), file, preview };
    });
    setPhotos((p) => [...p, ...items]);
  };

  const save = async () => {
    setError(null);
    const supabase = supabaseBrowser();
    const uploaded: string[] = [];
    try {
      for (let i = 0; i < photos.length; i++) {
        setProgress(`Enviando foto ${i + 1} de ${photos.length}…`);
        const { file } = await compressImageWithSize(photos[i].file, 1080, 0.82);
        const path = `${meId}/h/${crypto.randomUUID()}.${file.type === "image/webp" ? "webp" : "jpg"}`;
        const { error: upErr } = await supabase.storage.from("stories").upload(path, file, { contentType: file.type });
        if (upErr) throw upErr;
        uploaded.push(path);
      }
      setProgress("Salvando…");
      const { data, error: e2 } = await supabase.rpc("save_highlight", {
        p_highlight: existing?.id ?? null,
        p_title: title,
        p_story_ids: [],
        p_new_paths: uploaded,
      });
      if (e2) throw e2;
      toast(existing ? "Fotos adicionadas" : "Destaque criado");
      router.push(`/social/destaques/${data as string}`);
      router.refresh();
    } catch (e) {
      if (uploaded.length) await supabase.storage.from("stories").remove(uploaded);
      setError(errorMessage(e));
      setProgress(null);
    }
  };

  const busy = progress !== null;

  return (
    <div className="flex flex-col gap-4">
      {!existing ? (
        <>
          <Field label="Título">
            <input value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Eventos" className={inputClass} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {HIGHLIGHT_SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => setTitle(s)} className="rounded-full bg-uva px-3 py-1.5 text-sm font-bold">
                {s}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-texto-2">
          Adicionando a <strong>{existing.title}</strong>.
        </p>
      )}

      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((p, i) => (
          <li key={p.key} className="relative aspect-[9/16] overflow-hidden rounded-xl bg-uva">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.preview} alt={`Foto ${i + 1}`} className="size-full object-cover" />
            <button
              type="button"
              aria-label={`Tirar a foto ${i + 1}`}
              disabled={busy}
              onClick={() => setPhotos((x) => x.filter((y) => y.key !== p.key))}
              className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-noite/80 text-sm"
            >
              ✕
            </button>
          </li>
        ))}
        {photos.length < MAX ? (
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-borda text-texto-3"
            >
              <span className="text-3xl">+</span>
              <span className="text-xs font-bold">Fotos</span>
            </button>
          </li>
        ) : null}
      </ul>
      <p className="text-sm text-texto-3">Dica: dá também para destacar um story pelo próprio story (botão “Destacar”).</p>

      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button loading={busy} disabled={!photos.length || !title.trim()} onClick={save}>
        {progress ?? (existing ? "Adicionar fotos" : "Criar destaque")}
      </Button>
    </div>
  );
}
