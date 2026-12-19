"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, Field, textareaClass } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { VISIBILITY_LABEL, type Post } from "@/lib/types";
import { filesByBucket } from "@/lib/post-files";
import { ReportButton } from "./profile-client";
import { ReelInline } from "./reels/reel-video";

/** Uma publicação no feed ou na página dela (RF-06). */
export function PostCard({ post, meId, full = false }: { post: Post; meId: string; full?: boolean }) {
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);
  const toast = useToast();
  const isMine = post.author.id === meId;
  const href = `/social/post/${post.id}`;

  const toggleLike = async () => {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    const { data, error } = await supabaseBrowser().rpc("toggle_like", { p_post: post.id });
    if (error) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      return toast(errorMessage(error), "erro");
    }
    if (data !== next) {
      setLiked(Boolean(data));
      setLikes((n) => n + (data ? 1 : -1));
    }
  };

  const share = async () => {
    const url = `${window.location.origin}${href}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    try {
      if (nav.share) return await nav.share({ title: `Publicação de ${post.author.nickname}`, url });
      await navigator.clipboard.writeText(url);
      toast("Link da publicação copiado");
    } catch {
      // Compartilhamento cancelado.
    }
  };

  return (
    <article className="flex flex-col gap-2.5 rounded-3xl bg-uva pb-3">
      <header className="flex items-center gap-3 px-3 pt-3">
        <Link href={`/social/perfil/${post.author.username}`} className="flex min-w-0 flex-1 items-center gap-2.5 text-texto no-underline">
          <Avatar name={post.author.nickname} url={post.author.avatar_url} role={post.author.role} size={40} />
          <span className="flex min-w-0 flex-col">
            <strong className="truncate">{post.author.nickname}</strong>
            <span className="text-xs text-texto-3" suppressHydrationWarning>
              {timeAgo(post.created_at)}
              {post.visibility !== "ALL" ? ` · ${VISIBILITY_LABEL[post.visibility]}` : ""}
              {post.pinned ? " · 📌 fixada" : ""}
            </span>
          </span>
        </Link>
        <PostMenu post={post} isMine={isMine} />
      </header>

      {post.kind === "REEL" ? <ReelInline post={post} /> : <Carousel post={post} />}

      <div className="flex items-center gap-1 px-2">
        <button type="button" onClick={toggleLike} aria-pressed={liked} aria-label={liked ? "Descurtir" : "Curtir"} className="flex size-11 items-center justify-center">
          <HeartIcon filled={liked} />
        </button>
        <Link href={href} aria-label="Comentar" className="flex size-11 items-center justify-center text-texto">
          <CommentIcon />
        </Link>
        <button type="button" onClick={share} aria-label="Compartilhar" className="flex size-11 items-center justify-center text-texto">
          <ShareIcon />
        </button>
      </div>

      <div className="flex flex-col gap-1 px-4">
        {likes > 0 ? <strong className="text-sm">{likes === 1 ? "1 curtida" : `${likes} curtidas`}</strong> : null}
        {post.caption ? (
          <p className={`whitespace-pre-line break-words text-sm ${full ? "" : "line-clamp-3"}`}>
            <strong>{post.author.nickname}</strong> {post.caption}
          </p>
        ) : null}
        {post.tags.length ? (
          <p className="text-sm text-texto-2">
            com{" "}
            {post.tags.map((t, i) => (
              <span key={t.username}>
                {i ? ", " : ""}
                <Link href={`/social/perfil/${t.username}`}>{t.nickname}</Link>
              </span>
            ))}
          </p>
        ) : null}
        {!full && post.comments > 0 ? (
          <Link href={href} className="text-sm text-texto-3 no-underline">
            {post.comments === 1 ? "Ver 1 comentário" : `Ver os ${post.comments} comentários`}
          </Link>
        ) : null}
        {!full && post.comments === 0 ? (
          <Link href={href} className="text-sm text-texto-3 no-underline">
            Comentar
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function Carousel({ post }: { post: Post }) {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const first = post.media[0];
  // Proporção da primeira foto, entre 4:5 (em pé) e 1.91:1 (deitada), como no Instagram.
  const ratio = first?.width && first?.height ? Math.min(1.91, Math.max(0.8, first.width / first.height)) : 1;
  return (
    <div className="relative">
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ aspectRatio: String(ratio) }}
      >
        {post.media.map((m, i) => (
          <div key={m.path} className="h-full w-full shrink-0 snap-center bg-uva-clara">
            {m.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={m.url}
                alt={`Foto ${i + 1} de ${post.media.length} da publicação de ${post.author.nickname}`}
                loading={i === 0 ? "eager" : "lazy"}
                decoding="async"
                className="size-full object-cover"
              />
            ) : null}
          </div>
        ))}
      </div>
      {post.media.length > 1 ? (
        <>
          <span className="absolute right-3 top-3 rounded-full bg-noite/70 px-2 py-0.5 text-xs font-bold">
            {index + 1}/{post.media.length}
          </span>
          <span className="absolute inset-x-0 bottom-2 flex justify-center gap-1" aria-hidden>
            {post.media.map((m, i) => (
              <span key={m.path} className={`size-1.5 rounded-full ${i === index ? "bg-white" : "bg-white/40"}`} />
            ))}
          </span>
        </>
      ) : null}
    </div>
  );
}

function PostMenu({ post, isMine }: { post: Post; isMine: boolean }) {
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<null | "edit" | "delete">(null);
  const [caption, setCaption] = useState(post.caption ?? "");
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const run = async (fn: () => Promise<{ error: unknown }>, ok: string) => {
    setLoading(true);
    const { error } = await fn();
    setLoading(false);
    if (error) {
      toast(errorMessage(error), "erro");
      return false;
    }
    toast(ok);
    setMenu(false);
    setDialog(null);
    router.refresh();
    return true;
  };

  if (!isMine) {
    return (
      <>
        <MoreButton label="Mais opções" onClick={() => setMenu(true)} />
        <Sheet open={menu} onClose={() => setMenu(false)} title={post.kind === "REEL" ? "Reel" : "Publicação"}>
          {post.tagged_me ? (
            <Button
              variant="fantasma"
              loading={loading}
              onClick={() => run(() => Promise.resolve(supabaseBrowser().rpc("remove_my_tag", { p_post: post.id })), "Você saiu desta publicação")}
            >
              Remover minha marcação
            </Button>
          ) : null}
          <ReportButton type="POST" targetId={post.id} label="Denunciar publicação" className="h-[52px] rounded-2xl bg-uva-clara font-bold text-coral" />
        </Sheet>
      </>
    );
  }

  const supabase = supabaseBrowser();
  return (
    <>
      <MoreButton label="Opções da publicação" onClick={() => setMenu(true)} />
      <Sheet open={menu} onClose={() => setMenu(false)} title="Sua publicação">
        <Button variant="fantasma" onClick={() => { setMenu(false); setDialog("edit"); }}>
          Editar legenda
        </Button>
        <Button
          variant="fantasma"
          loading={loading}
          onClick={() => run(() => Promise.resolve(supabase.rpc("pin_post", { p_post: post.id, p_pin: !post.pinned })), post.pinned ? "Publicação desafixada" : "Publicação fixada no perfil")}
        >
          {post.pinned ? "Desafixar do perfil" : "Fixar no perfil"}
        </Button>
        <Button variant="destrutivo" onClick={() => { setMenu(false); setDialog("delete"); }}>
          Excluir publicação
        </Button>
      </Sheet>
      <Sheet open={dialog === "edit"} onClose={() => setDialog(null)} title="Editar legenda">
        <Field label={`Legenda (${caption.length}/1000)`}>
          <textarea value={caption} maxLength={1000} onChange={(e) => setCaption(e.target.value)} className={textareaClass} />
        </Field>
        <Button loading={loading} onClick={() => run(() => Promise.resolve(supabase.rpc("edit_post_caption", { p_post: post.id, p_caption: caption })), "Legenda salva")}>
          Salvar legenda
        </Button>
      </Sheet>
      <Confirm
        open={dialog === "delete"}
        title="Excluir esta publicação?"
        message="As fotos, curtidas e comentários somem para sempre."
        confirmLabel="Excluir publicação"
        destructive
        loading={loading}
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          setLoading(true);
          const { data, error } = await supabase.rpc("delete_post", { p_post: post.id });
          if (!error && Array.isArray(data) && data.length) {
            for (const [bucket, paths] of filesByBucket(data as string[])) await supabase.storage.from(bucket).remove(paths);
          }
          setLoading(false);
          if (error) return toast(errorMessage(error), "erro");
          setDialog(null);
          toast("Publicação excluída");
          if (window.location.pathname.startsWith("/social/post/")) router.replace("/social/eu");
          router.refresh();
        }}
      />
    </>
  );
}

function MoreButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-11 shrink-0 items-center justify-center text-texto-2">
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="5" cy="12" r="1.8" />
        <circle cx="12" cy="12" r="1.8" />
        <circle cx="19" cy="12" r="1.8" />
      </svg>
    </button>
  );
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill={filled ? "#FF7A6B" : "none"} stroke={filled ? "#FF7A6B" : "currentColor"} strokeWidth="2" strokeLinejoin="round">
      <path d="M12 21s-7.5-4.6-9.6-9A5.5 5.5 0 0 1 12 6.1 5.5 5.5 0 0 1 21.6 12c-2.1 4.4-9.6 9-9.6 9z" />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M21 12a8.5 8.5 0 0 1-12.4 7.6L3 21l1.4-5.4A8.5 8.5 0 1 1 21 12z" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M22 3L11 13M22 3l-7 18-4-8-8-4z" />
    </svg>
  );
}
