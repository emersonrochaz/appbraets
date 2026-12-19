/** Presentes 2.2: classes, raridades e preços (o preço vale o que o banco disser; aqui é só para mostrar). */

export type GiftRarity = "COMUM" | "INCOMUM" | "RARO" | "EPICO" | "LENDARIO";
export type GiftCategory = "AMIZADE" | "SE_CONHECENDO" | "NAMORO" | "CASAMENTO" | "CLASSICO";

export type CatalogGift = {
  id: string;
  code: string;
  name: string;
  emoji: string;
  category: GiftCategory;
  rarity: GiftRarity;
  cost_points: number | null;
  enabled: boolean;
  purchase_mode: "POINTS" | "REAL_MONEY_FUTURE";
  asset_path: string | null;
  thumb_path: string | null;
  sort_order: number;
  created_at: string;
};

export const RARITIES: GiftRarity[] = ["COMUM", "INCOMUM", "RARO", "EPICO", "LENDARIO"];

export const RARITY_LABEL: Record<GiftRarity, string> = {
  COMUM: "Comum",
  INCOMUM: "Incomum",
  RARO: "Raro",
  EPICO: "Épico",
  LENDARIO: "Lendário",
};

export const RARITY_COLOR: Record<GiftRarity, string> = {
  COMUM: "#9CA3AF",
  INCOMUM: "#22C55E",
  RARO: "#3B82F6",
  EPICO: "#A855F7",
  LENDARIO: "#EAB308",
};

export const RARITY_EFFECT: Record<GiftRarity, string> = {
  COMUM: "Sem efeito",
  INCOMUM: "Brilho suave",
  RARO: "Entrada animada com reflexo",
  EPICO: "Partículas",
  LENDARIO: "Cena especial",
};

export const CATEGORIES: Exclude<GiftCategory, "CLASSICO">[] = ["AMIZADE", "SE_CONHECENDO", "NAMORO", "CASAMENTO"];

export const CATEGORY_LABEL: Record<GiftCategory, string> = {
  AMIZADE: "Amizade",
  SE_CONHECENDO: "Se conhecendo",
  NAMORO: "Namoro",
  CASAMENTO: "Casamento",
  CLASSICO: "Clássico",
};

export const CATEGORY_COLOR: Record<GiftCategory, string> = {
  AMIZADE: "#8B5CF6",
  SE_CONHECENDO: "#EC4899",
  NAMORO: "#EF4444",
  CASAMENTO: "#D4A017",
  CLASSICO: "#9E92C4",
};

export const isRarity = (v: unknown): v is GiftRarity => typeof v === "string" && (RARITIES as string[]).includes(v);

/** Casamento: visível na loja, mas bloqueado (pagamento real no futuro). */
export const isLocked = (g: Pick<CatalogGift, "enabled" | "purchase_mode" | "cost_points">) =>
  !g.enabled || g.purchase_mode !== "POINTS" || g.cost_points == null;

/** Dados do cartão de presente que vai no chat (metadata da mensagem GIFT). */
export type GiftCardMeta = {
  user_gift_id: string;
  code: string | null;
  name: string;
  rarity: string | null;
  category: string | null;
  image: string | null;
  thumb: string | null;
  emoji: string | null;
  message: string | null;
  sent_at: string;
  sender_id: string;
  receiver_id: string;
  sender_nickname: string | null;
  receiver_nickname: string | null;
};
