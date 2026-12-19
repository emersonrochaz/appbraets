"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, RoleBadge, Spinner } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { HIGHLIGHT_SUGGESTIONS, type Highlight, type Role, type Story } from "@/lib/types";
import { StoryPlayer, type PlayerItem } from "./story-player";
import { fire } from "@/lib/supabase/fire";

/** Endereço dos stories de uma pessoa com a fila de quem vem antes e depois. */
export function storiesHref(username: string, next: string[], prev: string[], fromEnd = false) {
  const q = new URLSearchParams({ fila: next.join(","), ant: prev.join(",") });
  if (fromEnd) q.set("fim", "1");
  return `/social/stories/${encodeURIComponent(username)}?${q.toString()}`;
}

type Owner = { username: string; nickname: string; avatar_url: string | null; role: Role };
type Viewer = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; viewed_at: string };

export function StoriesViewer({
  stories,
  startAt,
  owner,
  isMe,
  highlights,
  next = [],
  prev = [],
}: {
  stories: Story[];
  startAt: number;
  owner: Owner;
  isMe: boolean;
  highlights: Highlight[];
  /** Pessoas seguintes e anteriores na ordem das bolinhas do feed. */
  next?: string[];
  prev?: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [list, setList] = useState(stories);
  const [sheet, setSheet] = useState<"viewers" | "highlight" | "delete" | null>(null);
  const [current, setCurrent] = useState<Story | null>(null);

  const close = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push("/social");
  }, [router]);

  // Acabaram os stories desta pessoa: segue para a próxima (sem empilhar no histórico, para o
  // "voltar" do celular sair direto para o feed). Sem próxima, fecha.
  const me = isMe ? null : owner.username;
  const goNext = useCallback(() => {
    if (!next.length) return close();
    router.replace(storiesHref(next[0], next.slice(1), me ? [...prev, me] : prev));
  }, [next, prev, me, close, router]);
  const goPrev = useCallback(() => {
    if (!prev.length) return;
    router.replace(storiesHref(prev[prev.length - 1], me ? [me, ...next] : next, prev.slice(0, -1), true));
  }, [next, prev, me, router]);
  // Já deixa a próxima pessoa carregada para a troca ser rápida.
  useEffect(() => {
    if (next.length) router.prefetch(storiesHref(next[0], next.slice(1), me ? [...prev, me] : prev));
  }, [next, prev, me, router]);

  const onShow = useCallback(
    (item: PlayerItem) => {
      if (!isMe) fire(supabaseBrowser().rpc("mark_story_viewed", { p_story: item.id }));
    },
    [isMe],
  );

  const [viewers, setViewers] = useState<Viewer[] | null>(null);
  const open = (kind: "viewers" | "highlight" | "delete", s: Story) => {
    setCurrent(s);
    setSheet(kind);
    if (kind === "viewers") {
      setViewers(null);
      void supabaseBrowser()
        .rpc("story_viewers", { p_story: s.id })
        .then(({ data }) => setViewers((data ?? []) as Viewer[]));
    }
  };

  const [deleting, setDeleting] = useState(false);
  const remove = async () => {
    if (!current) return;
    setDeleting(true);
    const supabase = supabaseBrowser();
    const { data, error } = await supabase.rpc("delete_story", { p_story: current.id });
    setDeleting(false);
    if (error) return toast(errorMessage(error), "erro");
    const paths = (data ?? []) as string[];
    if (paths.length) await supabase.storage.from("stories").remove(paths);
    setSheet(null);
    toast("Story apagado");
    const rest = list.filter((s) => s.id !== current.id);
    if (!rest.length) {
      router.replace("/social");
      router.refresh();
      return;
    }
    setList(rest);
  };

  return (
    <>
      <StoryPlayer
        items={list}
        startAt={startAt}
        owner={owner}
        paused={sheet !== null}
        onShow={onShow}
        onEnd={goNext}
        onStart={prev.length ? goPrev : undefined}
        onClose={close}
        footer={
          isMe
            ? (item) => {
                const s = list.find((x) => x.id === item.id)!;
                return (
                  <>
                    <button type="button" onClick={() => open("viewers", s)} className="flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 font-bold">
                      👁 {s.views ?? 0}
                    </button>
                    <button type="button" onClick={() => open("highlight", s)} className="ml-auto min-h-11 rounded-full bg-white/15 px-4 font-bold">
                      ⭐ Destacar
                    </button>
                    <button type="button" onClick={() => open("delete", s)} className="min-h-11 rounded-full bg-white/15 px-4 font-bold">
                      Apagar
                    </button>
                  </>
                );
              }
            : undefined
        }
      />

      {isMe && current ? (
        <>
          <ViewersSheet open={sheet === "viewers"} rows={viewers} onClose={() => setSheet(null)} />
          <AddToHighlightSheet
            key={current.id}
            open={sheet === "highlight"}
            storyId={current.id}
            highlights={highlights}
            onClose={() => setSheet(null)}
          />
          <Confirm
            open={sheet === "delete"}
            title="Apagar este story?"
            message="Ele sai agora para todo mundo. Se estiver num destaque, continua lá."
            confirmLabel="Apagar story"
            destructive
            loading={deleting}
            onConfirm={remove}
            onClose={() => setSheet(null)}
          />
        </>
      ) : null}
    </>
  );
}

function ViewersSheet({ open, rows, onClose }: { open: boolean; rows: Viewer[] | null; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Quem viu">
      <p className="text-sm text-texto-2">Só você vê esta lista.</p>
      {rows === null ? (
        <span className="flex justify-center py-6 text-texto-2">
          <Spinner />
        </span>
      ) : rows.length === 0 ? (
        <p className="py-4 text-texto-2">Ninguém viu ainda.</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((v) => (
            <li key={v.id}>
              <Link href={`/social/perfil/${v.username}`} className="flex items-center gap-3 border-b border-uva-clara py-2.5 text-texto no-underline">
                <Avatar name={v.nickname} url={v.avatar_url} role={v.role} size={44} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <strong className="truncate">{v.nickname}</strong>
                  <span className="flex items-center gap-2 text-xs text-texto-3">
                    <RoleBadge role={v.role} />
                    {dateTime(v.viewed_at)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function AddToHighlightSheet({
  open,
  storyId,
  highlights,
  onClose,
}: {
  open: boolean;
  storyId: string;
  highlights: Highlight[];
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  const save = async (id: string | null, name: string) => {
    setBusy(id ?? "new");
    const { error } = await supabaseBrowser().rpc("save_highlight", {
      p_highlight: id,
      p_title: name,
      p_story_ids: [storyId],
      p_new_paths: [],
    });
    setBusy(null);
    if (error) return toast(errorMessage(error), "erro");
    toast(`Adicionado a “${name}”`);
    onClose();
    router.refresh();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Adicionar ao destaque">
      <p className="text-sm text-texto-2">O destaque fica no seu perfil até você tirar, mesmo depois que o story some.</p>
      {highlights.length ? (
        <ul className="flex flex-col gap-2">
          {highlights.map((h) => (
            <li key={h.id}>
              <Button variant="contorno" size="md" loading={busy === h.id} onClick={() => save(h.id, h.title)} className="w-full">
                {h.title} · {h.items}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Field label="Novo destaque">
        <input value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} placeholder="Título" className={inputClass} />
      </Field>
      <div className="flex flex-wrap gap-2">
        {HIGHLIGHT_SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => setTitle(s)} className="rounded-full bg-uva-clara px-3 py-1.5 text-sm font-bold">
            {s}
          </button>
        ))}
      </div>
      <Button loading={busy === "new"} disabled={!title.trim()} onClick={() => save(null, title.trim())}>
        Criar destaque
      </Button>
    </Sheet>
  );
}
