import type { StickerData } from "@/components/sticker-view";

export type Sticker = StickerData & {
  id: string;
  pack_id: string;
  has_audio: boolean;
  animated: boolean;
  emojis: string | null;
  label?: string | null;
  version: number;
  mine: boolean;
  position: number;
};

export type StickerCategory = "OFFICIAL" | "SUNDAY_CITY" | "MEMES" | "USER";

export const CATEGORY_LABEL: Record<StickerCategory, string> = {
  OFFICIAL: "Oficiais Bræts",
  SUNDAY_CITY: "Sunday City",
  MEMES: "Memes",
  USER: "Meus pacotes",
};

export type StickerPack = {
  id: string;
  name: string;
  category: StickerCategory;
  mine: boolean;
  position: number;
  size: number;
  stickers: Sticker[];
};

export type ChatLimits = {
  media_max_mb: number;
  voice_max_seconds: number;
  media_retention_days: number;
  sticker_side: number;
  sticker_max_kb: number;
  sticker_audio_max_kb: number;
  sticker_max_seconds: number;
  pack_max_mb: number;
  pack_max_stickers: number;
};

export type StickerLibrary = {
  packs: StickerPack[];
  favorites: Sticker[];
  recents: Sticker[];
  limits: ChatLimits;
  can_manage_official: boolean;
};

export const DEFAULT_LIMITS: ChatLimits = {
  media_max_mb: 25,
  voice_max_seconds: 900,
  media_retention_days: 90,
  sticker_side: 512,
  sticker_max_kb: 1024,
  sticker_audio_max_kb: 512,
  sticker_max_seconds: 15,
  pack_max_mb: 5,
  pack_max_stickers: 30,
};
