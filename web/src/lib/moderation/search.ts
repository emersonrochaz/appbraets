/** Busca simples nas páginas da Consulta (RN19): sem acento e sem diferença de maiúsculas. */

export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function slugify(s: string) {
  return fold(s)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export type Hit = { slug: string; page: string; section: string; anchor: string; before: string; match: string; after: string };

export function searchArticles(articles: { slug: string; title: string; body_md: string }[], query: string, max = 20): Hit[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const hits: Hit[] = [];
  for (const a of articles) {
    let section = a.title;
    for (const raw of a.body_md.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
      const heading = raw.match(/^#{1,4}\s+(.+)$/m);
      if (heading && raw.trim().startsWith("#")) section = heading[1].trim();
      const text = raw
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/:?-{3,}:?/g, " ")
        .replace(/[#*_>`|]/g, " ")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
      const i = fold(text).indexOf(q);
      if (i < 0) continue;
      const start = Math.max(0, i - 70);
      const end = Math.min(text.length, i + q.length + 90);
      hits.push({
        slug: a.slug,
        page: a.title,
        section,
        anchor: slugify(section),
        before: (start > 0 ? "…" : "") + text.slice(start, i),
        match: text.slice(i, i + q.length),
        after: text.slice(i + q.length, end) + (end < text.length ? "…" : ""),
      });
      if (hits.length >= max) return hits;
    }
  }
  return hits;
}
