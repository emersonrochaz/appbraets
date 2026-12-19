import type { Music } from "@/lib/types";

/**
 * Músicas dos stories e reels: busca no catálogo público do iTunes (Search API, sem chave) e
 * usa a prévia oficial de 30 s. O app guarda só os dados da faixa e o link da prévia.
 * (O Spotify não entrega prévias para apps novos desde nov/2024.)
 */
export const MUSIC_PREVIEW_SECONDS = 30;
/** Duração do trecho tocado num story (o story com música fica 15 s na tela). */
export const STORY_MUSIC_SECONDS = 15;

/** Reações rápidas dos stories (as mesmas aceitas pelo banco, 0025). */
export const STORY_REACTIONS = ["❤️", "😂", "😮", "😢", "🔥", "👏"] as const;

export type MusicResult = Music & { duration_ms?: number; album?: string; explicit?: boolean };

type ItunesTrack = {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
  trackTimeMillis?: number;
  trackExplicitness?: string;
};

const APPLE = /^https:\/\/[a-z0-9.-]+\.(apple\.com|mzstatic\.com)\/[^\s"<>]+$/;

/** Converte a resposta do iTunes na lista usada pelo app (só faixas com prévia de links da Apple). */
export function parseItunes(json: unknown): MusicResult[] {
  const results = (json as { results?: ItunesTrack[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: MusicResult[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    if (r.kind !== "song" || !r.trackId || !r.trackName || !r.previewUrl || !APPLE.test(r.previewUrl)) continue;
    const id = String(r.trackId);
    if (seen.has(id)) continue;
    seen.add(id);
    const cover = r.artworkUrl100 && APPLE.test(r.artworkUrl100) ? r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/300x300bb.") : undefined;
    out.push({
      track_id: id,
      title: r.trackName.slice(0, 200),
      artist: r.artistName?.slice(0, 200),
      album: r.collectionName,
      cover,
      preview: r.previewUrl,
      url: r.trackViewUrl && /^https:\/\/[a-z0-9.-]+\.apple\.com\//.test(r.trackViewUrl) ? r.trackViewUrl.split("?")[0] : undefined,
      duration_ms: r.trackTimeMillis,
      explicit: r.trackExplicitness === "explicit",
    });
  }
  return out;
}

/** Só os campos que vão para o banco (o banco confere de novo). */
export function toMusic(m: MusicResult, start: number): Music {
  return {
    track_id: m.track_id,
    title: m.title,
    artist: m.artist,
    cover: m.cover,
    preview: m.preview,
    url: m.url,
    start: Math.max(0, Math.min(29, Math.round(start * 10) / 10)),
  };
}

export const musicLabel = (m: Pick<Music, "title" | "artist">) => (m.artist ? `${m.title} · ${m.artist}` : m.title);
