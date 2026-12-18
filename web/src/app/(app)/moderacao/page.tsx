import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/ui";
import { searchArticles } from "@/lib/moderation/search";
import { createClient } from "@/lib/supabase/server";
import { AskAI } from "./ask-ai";

export const metadata: Metadata = { title: "Moderação" };

const SUBTITLE: Record<string, string> = {
  SERVER_RULES: "Regras que valem para todos",
  MOD_RULES: "Tiers, punições e escalonamento",
  GAME_UPDATE: "Notas da atualização do jogo",
};

/** Consulta (RN19): regras e atualizações, com busca e "Perguntar à IA". */
export default async function ConsultaPage({ searchParams }: PageProps<"/moderacao">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q : "";
  const supabase = await createClient();
  const { data } = await supabase
    .from("server_mod_articles")
    .select("slug, title, section, game_version, body_md")
    .order("sort_order");
  const articles = data ?? [];
  const hits = query ? searchArticles(articles, query) : [];

  return (
    <>
      <form role="search" action="/moderacao" className="flex gap-2">
        <label htmlFor="busca" className="sr-only">
          Buscar nas regras e atualizações
        </label>
        <input
          id="busca"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Buscar nas regras e atualizações"
          className="h-12 min-w-0 flex-1 rounded-xl border border-borda bg-uva-clara px-3.5 text-texto placeholder:text-texto-3 focus:border-lilas focus:outline-none"
        />
        <button type="submit" aria-label="Buscar" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-roxo text-white">
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
        </button>
      </form>
      <AskAI />

      {query ? (
        <section className="flex flex-col gap-2" aria-label="Resultados da busca">
          <h2 className="text-lg font-bold">
            {hits.length ? `${hits.length} ${hits.length === 1 ? "trecho encontrado" : "trechos encontrados"}` : "Nada encontrado"}
          </h2>
          {hits.length === 0 ? (
            <Empty>Não achei “{query}” nas regras nem nas atualizações. Tente outra palavra ou pergunte à IA.</Empty>
          ) : (
            <ul className="flex flex-col gap-2">
              {hits.map((h, i) => (
                <li key={i}>
                  <Link href={`/moderacao/artigo/${h.slug}#${h.anchor}`} className="flex flex-col gap-1 rounded-2xl bg-uva p-3 text-texto no-underline">
                    <span className="text-xs font-bold text-lilas">
                      {h.page} › {h.section}
                    </span>
                    <span className="text-sm text-texto-2">
                      {h.before}
                      <mark className="rounded bg-sol/30 px-0.5 text-texto">{h.match}</mark>
                      {h.after}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <ul className="flex flex-col">
        {articles.map((a) => (
          <li key={a.slug}>
            <Link
              href={`/moderacao/artigo/${a.slug}`}
              className="flex min-h-16 items-center justify-between gap-3 border-b border-uva-clara py-3 text-texto no-underline"
            >
              <span className="flex flex-col">
                <strong>{a.title}</strong>
                <span className="text-sm text-texto-2">
                  {SUBTITLE[a.section] ?? ""}
                  {a.game_version ? ` · versão ${a.game_version}` : ""}
                </span>
              </span>
              <span aria-hidden className="text-xl text-texto-3">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
