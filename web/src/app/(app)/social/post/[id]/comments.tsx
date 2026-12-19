"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar, Button } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";
import { ReportButton } from "../../profile-client";

export type CommentRow = {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  username: string;
  nickname: string;
  avatar_url: string | null;
  role: Role;
  can_delete: boolean;
  likes?: number;
  liked?: boolean;
};

/** Curtir um comentário: muda na hora e confere com o banco. */
function CommentLike({ c }: { c: CommentRow }) {
  const [liked, setLiked] = useState(Boolean(c.liked));
  const [likes, setLikes] = useState(c.likes ?? 0);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const toggle = async () => {
    if (busy) return;
    const next = !liked;
    setBusy(true);
    setLiked(next);
    setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    const { data, error } = await supabaseBrowser().rpc("toggle_comment_like", { p_comment: c.id });
    setBusy(false);
    if (error) {
      setLiked(!next);
      setLikes((n) => Math.max(0, n + (next ? -1 : 1)));
      return toast(errorMessage(error), "erro");
    }
    if (data !== next) {
      setLiked(Boolean(data));
      setLikes((n) => Math.max(0, n + (data ? 1 : -1)));
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      aria-label={liked ? `Descurtir o comentário de ${c.nickname}` : `Curtir o comentário de ${c.nickname}`}
      className="-mr-2 flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 text-texto-3"
    >
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill={liked ? "#FF7A6B" : "none"} stroke={liked ? "#FF7A6B" : "currentColor"} strokeWidth="2" strokeLinejoin="round">
        <path d="M12 21s-7.5-4.6-9.6-9A5.5 5.5 0 0 1 12 6.1 5.5 5.5 0 0 1 21.6 12c-2.1 4.4-9.6 9-9.6 9z" />
      </svg>
      {likes > 0 ? <span className="text-[11px] leading-none">{likes}</span> : null}
    </button>
  );
}

/** Comentários da publicação: quem escreveu ou o dono da publicação apaga. */
export function Comments({ postId, meId, initial }: { postId: string; meId: string; initial: CommentRow[] }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("add_comment", { p_post: postId, p_content: text });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    setText("");
    router.refresh();
  };

  const remove = async (id: string) => {
    setRemoving(id);
    const { error } = await supabaseBrowser().rpc("delete_comment", { p_comment: id });
    setRemoving(null);
    if (error) return toast(errorMessage(error), "erro");
    toast("Comentário apagado");
    router.refresh();
  };

  return (
    <section className="flex flex-col gap-3" aria-label="Comentários">
      <h2 className="text-lg font-bold">Comentários</h2>
      {initial.length === 0 ? <p className="text-texto-2">Ninguém comentou ainda.</p> : null}
      <ul className="flex flex-col gap-3">
        {initial.map((c) => (
          <li key={c.id} className="flex gap-3">
            <Link href={c.author_id === meId ? "/social/eu" : `/social/perfil/${c.username}`} className="shrink-0">
              <Avatar name={c.nickname} url={c.avatar_url} role={c.role} size={32} />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="whitespace-pre-line break-words text-sm">
                <strong>{c.nickname}</strong> {c.content}
              </p>
              <span className="flex items-center gap-3 text-xs text-texto-3">
                <span suppressHydrationWarning>{timeAgo(c.created_at)}</span>
                {c.can_delete ? (
                  <button type="button" disabled={removing === c.id} onClick={() => remove(c.id)} className="text-coral">
                    {removing === c.id ? "Apagando…" : "Apagar"}
                  </button>
                ) : null}
                {c.author_id !== meId ? <ReportButton type="COMMENT" targetId={c.id} className="text-xs text-texto-3" /> : null}
              </span>
            </div>
            <CommentLike c={c} />
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] flex gap-2 rounded-2xl bg-noite py-2">
        <label htmlFor="comentario" className="sr-only">
          Escrever comentário
        </label>
        <input
          id="comentario"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder="Adicione um comentário"
          className="h-12 w-full rounded-xl border border-borda bg-uva-clara px-3.5 text-base text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
        />
        <Button type="submit" size="md" loading={loading} disabled={!text.trim()} className="h-12 shrink-0">
          Enviar
        </Button>
      </form>
    </section>
  );
}
