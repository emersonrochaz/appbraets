"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MusicTag, unlockMedia } from "@/components/music";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Post } from "@/lib/types";
import { loadReels } from "../feed-actions";
import { ReelVideo, useReelsMute } from "./reel-video";

/** Tela cheia de reels: rola um por vez; só o que está na tela toca. */
export function ReelsViewer({ initial, authorId, title, meId }: { initial: Post[]; authorId: string | null; title: string; meId: string }) {
  const [reels, setReels] = useState(initial);
  const [done, setDone] = useState(initial.length < 8);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useReelsMute(false);
  const [blocked, setBlocked] = useState(false);
  const loading = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Qual reel está na tela (mais da metade visível).
  useEffect(() => {
    const root = list.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [reels.length]);

  // Perto do fim: busca mais.
  useEffect(() => {
    if (done || loading.current || active < reels.length - 3) return;
    loading.current = true;
    void loadReels(authorId, reels[reels.length - 1].created_at).then((more) => {
      loading.current = false;
      setReels((r) => [...r, ...more.filter((m) => !r.some((x) => x.id === m.id))]);
      if (more.length < 8) setDone(true);
    });
  }, [active, reels, done, authorId]);

  const close = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push("/social");
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = Math.max(0, Math.min(reels.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
        list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ behavior: "smooth" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, reels.length, close]);

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black text-white">
      <div className="relative h-full w-full max-w-[480px]">
        <header className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-2 pt-[calc(env(safe-area-inset-top)+0.25rem)]">
          <button type="button" onClick={close} aria-label="Fechar" className="flex size-11 items-center justify-center text-2xl drop-shadow">
            ✕
          </button>
          <h1 className="truncate font-display text-xl drop-shadow">{title}</h1>
          <button
            type="button"
            onClick={() => {
              setMuted(!muted);
              setBlocked(false);
            }}
            aria-label={muted ? "Ligar o som" : "Tirar o som"}
            aria-pressed={muted}
            className="ml-auto flex size-11 items-center justify-center text-xl drop-shadow"
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <Link href="/social/publicar?tipo=reel" aria-label="Novo reel" className="flex size-11 items-center justify-center text-3xl text-white no-underline drop-shadow">
            +
          </Link>
        </header>

        {reels.length ? (
          <div ref={list} className="h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {reels.map((r, i) => (
              <section key={r.id} data-index={i} className="relative h-full w-full snap-start snap-always" aria-label={`Reel ${i + 1} de ${reels.length}`}>
                {Math.abs(i - active) <= 2 ? (
                  <ReelSlide
                    post={r}
                    active={i === active}
                    muted={muted}
                    meId={meId}
                    onBlocked={i === active ? setBlocked : undefined}
                  />
                ) : null}
              </section>
            ))}
            {done ? (
              <section className="flex h-1/3 snap-start flex-col items-center justify-center gap-3 text-white/70">
                <p>Você viu todos os reels.</p>
                <Link href="/social/publicar?tipo=reel" className="rounded-full bg-white px-4 py-2 font-bold text-black no-underline">
                  Postar um reel
                </Link>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
            <span className="text-5xl" aria-hidden>🎬</span>
            <p className="text-white/80">Nenhum reel ainda. Que tal postar o primeiro?</p>
            <Link href="/social/publicar?tipo=reel" className="rounded-full bg-white px-5 py-2.5 font-bold text-black no-underline">
              Postar um reel
            </Link>
          </div>
        )}

        {blocked && !muted ? (
          <button
            type="button"
            onClick={() => {
              const v = list.current?.querySelector<HTMLVideoElement>(`[data-index="${active}"] video`);
              unlockMedia(reels[active]?.video_muted ? null : v);
              setBlocked(false);
            }}
            className="absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm font-bold"
          >
            🔊 Toque para ouvir
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ReelSlide({ post, active, muted, meId, onBlocked }: { post: Post; active: boolean; muted: boolean; meId: string; onBlocked?: (b: boolean) => void }) {
  const [paused, setPaused] = useState(false);
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);
  const [expanded, setExpanded] = useState(false);
  const toast = useToast();
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    // Saiu e voltou: começa tocando de novo.
    setPrevActive(active);
    setPaused(false);
  }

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
    const url = `${window.location.origin}/social/reels?id=${post.id}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    try {
      if (nav.share) return await nav.share({ title: `Reel de ${post.author.nickname}`, url });
      await navigator.clipboard.writeText(url);
      toast("Link do reel copiado");
    } catch {
      // Compartilhamento cancelado.
    }
  };

  return (
    <>
      <ReelVideo post={post} active={active} muted={muted} paused={paused} fit="contain" onBlocked={onBlocked} />
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        onDoubleClick={() => !liked && void toggleLike()}
        aria-label={paused ? "Continuar" : "Pausar"}
        className="absolute inset-0 z-[1]"
      />
      {paused ? (
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 text-6xl drop-shadow">
          ▶
        </span>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-1/2 bg-gradient-to-t from-black/75 to-transparent" />

      <aside className="absolute bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-2 z-10 flex flex-col items-center gap-3">
        <button type="button" onClick={toggleLike} aria-pressed={liked} aria-label={liked ? "Descurtir" : "Curtir"} className="flex flex-col items-center text-xs font-bold">
          <span className="flex size-11 items-center justify-center text-3xl drop-shadow">{liked ? "❤️" : "🤍"}</span>
          {likes}
        </button>
        <Link href={`/social/post/${post.id}`} aria-label="Comentários" className="flex flex-col items-center text-xs font-bold text-white no-underline">
          <span className="flex size-11 items-center justify-center text-3xl drop-shadow">💬</span>
          {post.comments}
        </Link>
        <button type="button" onClick={share} aria-label="Compartilhar" className="flex flex-col items-center text-xs font-bold">
          <span className="flex size-11 items-center justify-center text-3xl drop-shadow">↗️</span>
        </button>
      </aside>

      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 px-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] pr-16">
        <Link href={`/social/perfil/${post.author.username}`} className="flex items-center gap-2 text-white no-underline">
          <Avatar name={post.author.nickname} url={post.author.avatar_url} role={post.author.role} size={36} />
          <strong className="truncate drop-shadow">{post.author.id === meId ? "Você" : post.author.nickname}</strong>
          <span className="shrink-0 text-xs text-white/70" suppressHydrationWarning>
            {timeAgo(post.created_at)}
          </span>
        </Link>
        {post.caption ? (
          <button type="button" onClick={() => setExpanded((e) => !e)} className={`text-left text-sm drop-shadow ${expanded ? "max-h-40 overflow-y-auto" : "line-clamp-2"}`}>
            {post.caption}
          </button>
        ) : null}
        {post.tags.length ? (
          <p className="truncate text-sm text-white/85">
            com{" "}
            {post.tags.map((t, i) => (
              <span key={t.username}>
                {i ? ", " : ""}
                <Link href={`/social/perfil/${t.username}`} className="font-bold text-white">
                  {t.nickname}
                </Link>
              </span>
            ))}
          </p>
        ) : null}
        {post.music ? (
          post.music.url ? (
            <a href={post.music.url} target="_blank" rel="noopener noreferrer" className="flex text-white no-underline" aria-label={`Ouvir ${post.music.title} no Apple Music`}>
              <MusicTag music={post.music} />
            </a>
          ) : (
            <MusicTag music={post.music} />
          )
        ) : null}
      </div>
    </>
  );
}
