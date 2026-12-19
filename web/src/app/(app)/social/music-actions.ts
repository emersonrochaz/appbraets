"use server";
import { parseItunes, type MusicResult } from "@/lib/music";
import { createClient } from "@/lib/supabase/server";

// Catálogo público do iTunes (Search API, sem chave). MUSIC_SEARCH_URL só troca o endereço em testes locais.
const BASE = process.env.MUSIC_SEARCH_URL || "https://itunes.apple.com/search";

/** Busca músicas para stories e reels (só para quem está logado). */
export async function searchMusic(query: string): Promise<{ ok: true; results: MusicResult[] } | { ok: false; error: string }> {
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return { ok: true, results: [] };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { ok: false, error: "Entre de novo para buscar músicas." };

  const url = `${BASE}?${new URLSearchParams({ term: q, media: "music", entity: "song", country: "BR", limit: "25", lang: "pt_br" })}`;
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, error: "A busca de músicas não respondeu. Tente de novo." };
    return { ok: true, results: parseItunes(await res.json()) };
  } catch {
    return { ok: false, error: "A busca de músicas não respondeu. Tente de novo." };
  }
}
