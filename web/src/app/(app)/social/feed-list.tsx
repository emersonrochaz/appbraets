"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, Empty, buttonClass } from "@/components/ui";
import type { Post } from "@/lib/types";
import { loadFeed, loadProfilePosts, loadProfileTab } from "./feed-actions";
import { PostCard } from "./post-card";

/** Lista do Feed da Família, com "Carregar mais". */
export function FeedList({ initial, scope, meId }: { initial: Post[]; scope: "ALL" | "FRIENDS"; meId: string }) {
  const [posts, setPosts] = useState(initial);
  const [done, setDone] = useState(initial.length < 10);
  const [loading, setLoading] = useState(false);

  if (!posts.length) {
    return (
      <Empty action={<Link href="/social/publicar" className={buttonClass("primario", "md")}>Fazer a primeira publicação</Link>}>
        {scope === "FRIENDS"
          ? "Seus amigos ainda não publicaram nada. Veja o feed de todos ou adicione amigos pelos perfis."
          : "Ninguém publicou ainda. Que tal começar?"}
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {posts.map((p) => (
        <PostCard key={p.id} post={p} meId={meId} />
      ))}
      {!done ? (
        <Button
          variant="fantasma"
          loading={loading}
          onClick={async () => {
            setLoading(true);
            const more = await loadFeed(scope, posts[posts.length - 1].created_at);
            setLoading(false);
            setPosts((p) => [...p, ...more.filter((m) => !p.some((x) => x.id === m.id))]);
            if (more.length < 10) setDone(true);
          }}
        >
          Carregar mais
        </Button>
      ) : (
        <p className="py-2 text-center text-sm text-texto-3">Você chegou ao fim do feed.</p>
      )}
    </div>
  );
}

export type GridTab = "publicacoes" | "reels" | "marcacoes";

const EMPTY: Record<GridTab, [string, string]> = {
  publicacoes: ["Você ainda não publicou nada.", "Nenhuma publicação para mostrar."],
  reels: ["Você ainda não postou reels.", "Nenhum reel para mostrar."],
  marcacoes: ["Quando alguém marcar você numa publicação, ela aparece aqui.", "Nenhuma publicação com marcação para mostrar."],
};

/** Grade de 3 colunas do perfil: Publicações, Reels ou Marcações. */
export function PostGrid({
  initial,
  userId,
  username,
  isMe,
  tab = "publicacoes",
}: {
  initial: Post[];
  userId: string;
  username: string;
  isMe: boolean;
  tab?: GridTab;
}) {
  const [posts, setPosts] = useState(initial);
  const [done, setDone] = useState(initial.length < 30);
  const [loading, setLoading] = useState(false);

  if (!posts.length) {
    return (
      <Empty
        action={
          isMe && tab !== "marcacoes" ? (
            <Link href={tab === "reels" ? "/social/publicar?tipo=reel" : "/social/publicar"} className={buttonClass("primario", "md")}>
              {tab === "reels" ? "Novo reel" : "Nova publicação"}
            </Link>
          ) : undefined
        }
      >
        {EMPTY[tab][isMe ? 0 : 1]}
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-2xl">
        {posts.map((p) => {
          const reel = p.kind === "REEL";
          const href = !reel ? `/social/post/${p.id}` : tab === "marcacoes" ? `/social/reels?id=${p.id}` : `/social/reels?id=${p.id}&de=${encodeURIComponent(username)}`;
          return (
          <li key={p.id} className={`relative bg-uva ${tab === "reels" ? "aspect-[9/16]" : "aspect-square"}`}>
            <Link href={href} aria-label={`${reel ? "Reel" : "Publicação"}${p.caption ? `: ${p.caption.slice(0, 60)}` : ""}`} className="block size-full">
              {p.media[0]?.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.media[0].thumb} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
              ) : reel ? (
                <span className="flex size-full items-center justify-center text-3xl" aria-hidden>🎬</span>
              ) : null}
              {p.pinned && tab === "publicacoes" ? <span className="absolute left-1 top-1 text-sm" aria-label="fixada">📌</span> : null}
              {reel ? (
                <span className="absolute right-1 top-1 drop-shadow" aria-label="reel">
                  <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="white">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              ) : null}
              {p.media.length > 1 ? (
                <span className="absolute right-1 top-1" aria-label="várias fotos">
                  <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="white">
                    <rect x="7" y="7" width="14" height="14" rx="2" />
                    <path d="M3 17V5a2 2 0 0 1 2-2h12" fill="none" stroke="white" strokeWidth="2" />
                  </svg>
                </span>
              ) : null}
            </Link>
          </li>
          );
        })}
      </ul>
      {!done ? (
        <Button
          variant="fantasma"
          loading={loading}
          onClick={async () => {
            setLoading(true);
            const last = (tab === "publicacoes" ? [...posts].reverse().find((p) => !p.pinned) : null) ?? posts[posts.length - 1];
            const more = tab === "publicacoes" ? await loadProfilePosts(userId, last.created_at) : await loadProfileTab(tab, userId, last.created_at);
            setLoading(false);
            setPosts((p) => [...p, ...more.filter((m) => !p.some((x) => x.id === m.id))]);
            if (more.length < 30) setDone(true);
          }}
        >
          Carregar mais
        </Button>
      ) : null}
    </div>
  );
}

/** Botão flutuante de nova publicação. */
export function NewPostFab() {
  return (
    <Link
      href="/social/publicar"
      aria-label="Nova publicação"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-[max(1rem,calc(50vw-224px))] z-30 flex size-14 items-center justify-center rounded-full bg-roxo text-white shadow-[0_6px_20px_rgba(124,58,237,.5)] no-underline"
    >
      <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </Link>
  );
}
