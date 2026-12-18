import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { RestoreButton } from "./restore";

export const metadata: Metadata = { title: "Histórico" };

export default async function HistoricoPage({ params }: PageProps<"/moderacao/artigo/[slug]/historico">) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("server_mod_articles").select("id, slug, title").eq("slug", slug).maybeSingle();
  if (!a) notFound();
  const { data: revs } = await supabase
    .from("server_mod_article_revisions")
    .select("id, title, body_md, edited_at, editor:users!server_mod_article_revisions_edited_by_fkey(nickname)")
    .eq("article_id", a.id)
    .order("edited_at", { ascending: false })
    .limit(50);

  return (
    <>
      <Link href={`/moderacao/artigo/${a.slug}`} className="text-sm">
        ← {a.title}
      </Link>
      <h2 className="font-display text-[26px]">Histórico</h2>
      {revs?.length ? (
        <ul className="flex flex-col gap-2">
          {revs.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-2xl bg-uva p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex flex-col">
                  <strong>{r.title}</strong>
                  <span className="text-sm text-texto-2">
                    Versão de {dateTime(r.edited_at)}
                    {(r.editor as unknown as { nickname: string } | null)?.nickname
                      ? ` · ${(r.editor as unknown as { nickname: string }).nickname}`
                      : ""}
                  </span>
                </span>
                <RestoreButton id={r.id} slug={a.slug} when={dateTime(r.edited_at)} />
              </div>
              <details>
                <summary className="cursor-pointer text-sm text-lilas">Ver texto</summary>
                <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-noite p-3 text-xs text-texto-2">{r.body_md}</pre>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Esta página ainda não foi editada.</Empty>
      )}
    </>
  );
}
