"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, buttonClass, Field, inputClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { HighlightDetail } from "@/lib/types";
import { StoryPlayer } from "../stories/story-player";

type Item = HighlightDetail["items"][number];

/** Destaque: fica no perfil até o dono tirar. O dono troca a capa, tira fotos, renomeia ou apaga. */
export function HighlightViewer({ highlight, isMe }: { highlight: HighlightDetail; isMe: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState(highlight.items);
  const [title, setTitle] = useState(highlight.title);
  const [sheet, setSheet] = useState<"menu" | "remove" | "delete" | null>(null);
  const [current, setCurrent] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const profileHref = `/social/perfil/${highlight.owner.username}`;

  const close = useCallback(() => {
    router.push(isMe ? "/social/eu" : profileHref);
  }, [router, isMe, profileHref]);

  const cleanup = async (paths: unknown) => {
    const list = (paths ?? []) as string[];
    if (list.length) await supabaseBrowser().storage.from("stories").remove(list);
  };

  const setCover = async (it: Item) => {
    const { error } = await supabaseBrowser().rpc("set_highlight_cover", { p_highlight: highlight.id, p_path: it.path });
    if (error) return toast(errorMessage(error), "erro");
    toast("Capa trocada");
    router.refresh();
  };

  const removeItem = async () => {
    if (!current) return;
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("remove_highlight_item", { p_item: current.id });
    setBusy(false);
    if (error) return toast(errorMessage(error), "erro");
    await cleanup(data);
    setSheet(null);
    const rest = items.filter((i) => i.id !== current.id);
    if (!rest.length) {
      // Destaque sem fotos não aparece mais no perfil: apaga de vez.
      await supabaseBrowser().rpc("delete_highlight", { p_highlight: highlight.id });
      toast("Destaque apagado");
      router.push("/social/eu");
      router.refresh();
      return;
    }
    setItems(rest);
    toast("Foto tirada do destaque");
  };

  const removeHighlight = async () => {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("delete_highlight", { p_highlight: highlight.id });
    setBusy(false);
    if (error) return toast(errorMessage(error), "erro");
    await cleanup(data);
    toast("Destaque apagado");
    router.push("/social/eu");
    router.refresh();
  };

  const rename = async () => {
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("save_highlight", {
      p_highlight: highlight.id,
      p_title: title,
      p_story_ids: [],
      p_new_paths: [],
    });
    setBusy(false);
    if (error) return toast(errorMessage(error), "erro");
    toast("Nome salvo");
    setSheet(null);
    router.refresh();
  };

  return (
    <>
      <StoryPlayer
        items={items.map((i) => ({ id: i.id, url: i.url, caption: i.caption, created_at: i.added_at }))}
        owner={highlight.owner}
        title={`${highlight.owner.nickname} · ${title}`}
        paused={sheet !== null}
        onEnd={close}
        onClose={close}
        footer={
          isMe
            ? (p) => {
                const it = items.find((i) => i.id === p.id)!;
                return (
                  <>
                    <button type="button" onClick={() => setCover(it)} className="min-h-11 rounded-full bg-white/15 px-4 font-bold">
                      Usar como capa
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCurrent(it);
                        setSheet("remove");
                      }}
                      className="min-h-11 rounded-full bg-white/15 px-4 font-bold"
                    >
                      Tirar
                    </button>
                    <button type="button" aria-label="Mais opções" onClick={() => setSheet("menu")} className="ml-auto min-h-11 rounded-full bg-white/15 px-4 font-bold">
                      •••
                    </button>
                  </>
                );
              }
            : undefined
        }
      />
      {isMe ? (
        <>
          <Sheet open={sheet === "menu"} onClose={() => setSheet(null)} title="Destaque">
            <Field label="Nome">
              <input value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
            </Field>
            <Button loading={busy} disabled={!title.trim()} onClick={rename}>
              Salvar nome
            </Button>
            <Link href={`/social/destaques/novo?id=${highlight.id}`} className={buttonClass("contorno", "lg")}>
              Adicionar fotos
            </Link>
            <Button variant="destrutivo" onClick={() => setSheet("delete")}>
              Apagar destaque
            </Button>
          </Sheet>
          <Confirm
            open={sheet === "remove"}
            title="Tirar esta foto do destaque?"
            message="Ela deixa de aparecer no seu perfil."
            confirmLabel="Tirar foto"
            destructive
            loading={busy}
            onConfirm={removeItem}
            onClose={() => setSheet(null)}
          />
          <Confirm
            open={sheet === "delete"}
            title={`Apagar “${title}”?`}
            message="O destaque e as fotos dele saem do seu perfil. Não dá para desfazer."
            confirmLabel="Apagar destaque"
            destructive
            loading={busy}
            onConfirm={removeHighlight}
            onClose={() => setSheet(null)}
          />
        </>
      ) : null}
    </>
  );
}
