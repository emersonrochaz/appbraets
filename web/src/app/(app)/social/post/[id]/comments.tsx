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
};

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
