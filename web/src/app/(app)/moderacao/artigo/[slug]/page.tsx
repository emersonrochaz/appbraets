import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { buttonClass } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { resolveArticleImages } from "@/lib/moderation/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Consulta" };

export default async function ArtigoPage({ params }: PageProps<"/moderacao/artigo/[slug]">) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase
    .from("server_mod_articles")
    .select("id, slug, title, game_version, body_md, updated_at, editor:users!server_mod_articles_updated_by_fkey(nickname)")
    .eq("slug", slug)
    .maybeSingle();
  if (!a) notFound();
  const body = await resolveArticleImages(a.body_md);
  const editor = (a.editor as unknown as { nickname: string } | null)?.nickname;

  return (
    <article className="flex flex-col gap-4">
      <Link href="/moderacao" className="text-sm">
        ← Consulta
      </Link>
      <header className="flex flex-col gap-1">
        <h2 className="font-display text-[28px] leading-tight">{a.title}</h2>
        <span className="text-sm text-texto-3">
          {a.game_version ? `Versão ${a.game_version} · ` : ""}Atualizado {dateTime(a.updated_at)}
          {editor ? ` por ${editor}` : ""}
        </span>
      </header>
      <Markdown source={body} />
      <div className="flex gap-2 border-t border-uva-clara pt-4">
        <Link href={`/moderacao/artigo/${a.slug}/editar`} className={buttonClass("fantasma", "md")}>
          Editar
        </Link>
        <Link href={`/moderacao/artigo/${a.slug}/historico`} className={buttonClass("link", "md")}>
          Histórico
        </Link>
      </div>
    </article>
  );
}
