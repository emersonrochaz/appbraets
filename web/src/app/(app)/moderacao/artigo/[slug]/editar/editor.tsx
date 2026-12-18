"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button, Field, inputClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** Editar página da Consulta (RN19): Markdown, com upload de imagens. A versão anterior vai para o Histórico. */
export function ArticleEditor({ id, slug, title, body, userId }: { id: string; slug: string; title: string; body: string; userId: string }) {
  const [t, setT] = useState(title);
  const [b, setB] = useState(body);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  const insertAtCursor = (snippet: string) => {
    const el = area.current;
    const pos = el?.selectionStart ?? b.length;
    setB((prev) => prev.slice(0, pos) + snippet + prev.slice(pos));
  };

  const upload = async (f: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return toast("Use PNG, JPG ou WEBP.", "erro");
    if (f.size > 5 * 1024 * 1024) return toast("A imagem precisa ter até 5 MB.", "erro");
    setUploading(true);
    const path = `${slug}/${userId}-${Date.now()}.${f.type.split("/")[1]}`;
    const { error } = await supabaseBrowser().storage.from("mod-articles").upload(path, f, { contentType: f.type });
    setUploading(false);
    if (error) return toast(errorMessage(error), "erro");
    const legenda = f.name.replace(/\.[^.]+$/, "").replace(/[[\]]/g, "");
    insertAtCursor(`\n\n![${legenda}](storage:mod-articles/${path})\n\n`);
    toast("Imagem adicionada. Ajuste a legenda entre colchetes.");
  };

  const save = async () => {
    setSaving(true);
    const { error } = await supabaseBrowser().rpc("update_article", { p_article: id, p_title: t, p_body: b });
    setSaving(false);
    if (error) return toast(errorMessage(error), "erro");
    toast("Página salva");
    router.push(`/moderacao/artigo/${slug}`);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-3">
      <Field label="Título">
        <input value={t} maxLength={120} onChange={(e) => setT(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Texto (Markdown)" hint="## para seção, - para lista, **negrito**. Imagens entram onde o cursor estiver.">
        <textarea
          ref={area}
          value={b}
          onChange={(e) => setB(e.target.value)}
          className="min-h-[55dvh] w-full rounded-xl border border-borda bg-uva-clara px-3.5 py-3 font-mono text-sm text-texto focus:border-lilas focus:outline-none"
        />
      </Field>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button variant="fantasma" loading={uploading} onClick={() => file.current?.click()}>
        Adicionar imagem
      </Button>
      <Button loading={saving} disabled={!t.trim() || !b.trim() || (t === title && b === body)} onClick={save}>
        Salvar página
      </Button>
    </div>
  );
}
