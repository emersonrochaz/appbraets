"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, Notice, textareaClass } from "@/components/ui";
import { compressImageWithSize } from "@/lib/image";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { VISIBILITY_LABEL, type PostVisibility, type PublicUser } from "@/lib/types";

type Picked = { key: string; file: File; preview: string };
const MAX = 10;

/** Nova publicação: até 10 fotos (carrossel), legenda, marcações e quem pode ver. */
export function Composer({ meId }: { meId: string }) {
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<PostVisibility>("ALL");
  const [tags, setTags] = useState<PublicUser[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  // Libera as prévias só ao sair da tela (elas continuam na tela enquanto a lista muda).
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const room = MAX - photos.length;
    if (list.length > room) toast(`Dá para usar até ${MAX} fotos por publicação.`, "erro");
    const items = list.slice(0, room).map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return { key: crypto.randomUUID(), file, preview };
    });
    setPhotos((p) => [...p, ...items]);
  };

  const publish = async () => {
    if (!photos.length) return setError("Escolha pelo menos uma foto.");
    setError(null);
    const supabase = supabaseBrowser();
    const id = crypto.randomUUID();
    const uploaded: string[] = [];
    try {
      const media: { path: string; width: number; height: number }[] = [];
      for (let i = 0; i < photos.length; i++) {
        setProgress(`Enviando foto ${i + 1} de ${photos.length}…`);
        const { file, width, height } = await compressImageWithSize(photos[i].file, 1080, 0.82);
        const path = `${meId}/${id}/${i}.${file.type === "image/webp" ? "webp" : "jpg"}`;
        const { error: upErr } = await supabase.storage.from("posts").upload(path, file, { contentType: file.type });
        if (upErr) throw upErr;
        uploaded.push(path);
        media.push({ path, width, height });
      }
      setProgress("Publicando…");
      const { error: e2 } = await supabase.rpc("create_post", {
        p_id: id,
        p_caption: caption,
        p_visibility: visibility,
        p_media: media,
        p_tags: tags.map((t) => t.id),
      });
      if (e2) throw e2;
      toast("Publicado!");
      router.push("/social");
      router.refresh();
    } catch (e) {
      // Não deixa fotos soltas no armazenamento se a publicação falhou.
      if (uploaded.length) await supabase.storage.from("posts").remove(uploaded);
      setError(errorMessage(e));
      setProgress(null);
    }
  };

  const busy = progress !== null;

  return (
    <div className="flex flex-col gap-4">
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      {photos.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {photos.map((p, i) => (
            <li key={p.key} className="relative aspect-square overflow-hidden rounded-xl bg-uva">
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
              {i === 0 ? <span className="absolute bottom-1 left-1 rounded-full bg-noite/80 px-1.5 text-[11px] font-bold">capa</span> : null}
            </li>
          ))}
          {photos.length < MAX ? (
            <li>
              <button type="button" disabled={busy} onClick={() => input.current?.click()} className="flex aspect-square w-full items-center justify-center rounded-xl border-2 border-dashed border-borda text-3xl text-texto-3">
                +
              </button>
            </li>
          ) : null}
        </ul>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-borda bg-uva text-texto-2"
        >
          <span className="text-4xl" aria-hidden>📷</span>
          <span className="font-bold">Escolher fotos</span>
          <span className="text-sm text-texto-3">Até {MAX}. Mais de uma vira carrossel.</span>
        </button>
      )}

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
        As fotos são reduzidas no celular antes de enviar. Para poupar espaço, quem tem mais de 30 publicações perde as mais antigas
        depois de 30 dias (as fixadas ficam).
      </p>

      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button loading={busy} disabled={!photos.length} onClick={publish}>
        {progress ?? "Publicar"}
      </Button>
    </div>
  );
}

export function TagPicker({ meId, value, onChange }: { meId: string; value: PublicUser[]; onChange: (v: PublicUser[]) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("search_members", { p_search: q, p_limit: 8 });
      setResults(((data ?? []) as PublicUser[]).filter((u) => u.id !== meId));
    }, 250);
    return () => clearTimeout(t);
  }, [q, meId]);
  const shown = q.trim().length >= 2 ? results.filter((r) => !value.some((v) => v.id === r.id)) : [];

  return (
    <div className="flex flex-col gap-2">
      <Field label="Marcar pessoas">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Digite um nome" className={inputClass} autoComplete="off" />
      </Field>
      {shown.length ? (
        <ul className="flex flex-col rounded-xl bg-uva-clara">
          {shown.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => {
                  if (value.length < 20) onChange([...value, u]);
                  setQ("");
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left"
              >
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={32} />
                <span className="font-bold">{u.nickname}</span>
                <span className="text-sm text-texto-3">@{u.username}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {value.length ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((u) => (
            <li key={u.id}>
              <button type="button" onClick={() => onChange(value.filter((v) => v.id !== u.id))} className="rounded-full bg-uva-clara px-3 py-1 text-sm font-bold">
                {u.nickname} ✕
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
