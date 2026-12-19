import type { Role, ShownAvailability } from "@/lib/types";

export type ChatUser = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role };

export type MessageKind = "TEXT" | "IMAGE" | "VIDEO" | "FILE" | "VOICE" | "GIF" | "STICKER" | "POLL" | "GIFT" | "STORY_REPLY" | "SYSTEM";

export type Reaction = { emoji: string; count: number; mine: boolean; users: string[] };

export type ChatMessage = {
  id: string;
  conversation_id: string;
  client_id: string | null;
  kind: MessageKind;
  content: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  edited_at: string | null;
  updated_at: string | null;
  deleted: boolean;
  pinned: boolean;
  forwarded: boolean;
  sender: ChatUser;
  reply: {
    id: string;
    kind: MessageKind;
    deleted: boolean;
    content: string | null;
    metadata: Record<string, unknown> | null;
    sender_nickname: string;
    sender_id: string;
  } | null;
  reactions: Reaction[];
  favorite: boolean;
  /** Votos da enquete (só em POLL). */
  poll?: PollState | null;
  /** Só no aparelho: ainda enviando ou falhou. */
  local?: "pending" | "failed";
};

export type ConversationKind = "FAMILY" | "GENERAL" | "DIRECT" | "GROUP";
/** Grupos do sistema (Família Bræts e GERAL): ninguém sai, arquiva nem convida; a participação segue o cargo. */
export const isSystemConv = (k: ConversationKind) => k === "FAMILY" || k === "GENERAL";

export type GroupCategory = "GERAL" | "ADMINISTRACAO" | "MODERACAO" | "EVENTOS" | "EQUIPES";

export const GROUP_CATEGORY_LABEL: Record<GroupCategory, string> = {
  GERAL: "Geral",
  ADMINISTRACAO: "Administração",
  MODERACAO: "Moderação",
  EVENTOS: "Eventos",
  EQUIPES: "Equipes",
};

/** Categorias que só a staff cria (o banco confere de novo). */
export const STAFF_CATEGORIES: GroupCategory[] = ["ADMINISTRACAO", "MODERACAO"];

export type PollMeta = { question: string; options: string[]; multiple: boolean; closed_at?: string | null };
export type PollState = { counts: number[]; names: string[][]; mine: number[]; voters: number };

export type LinkPreview = { url: string; title: string; description?: string; site?: string };

/** Integrante para menções e gestão do grupo. */
export type GroupMember = ChatUser & {
  conv_role: "MEMBER" | "ADMIN";
  availability: ShownAvailability | null;
  silenced_until: string | null;
};

export type ConversationHeader = {
  id: string;
  kind: ConversationKind;
  title: string | null;
  description: string | null;
  avatar_url: string | null;
  category?: GroupCategory | null;
  only_admins: boolean;
  is_admin: boolean;
  /** Criou o grupo ou é staff: mexe em outros administradores. */
  is_owner?: boolean;
  can_post: boolean;
  members_count: number;
  online_count: number;
  partner: (ChatUser & { availability: ShownAvailability | null; can_message: boolean }) | null;
  me: {
    last_read_at: string;
    muted: boolean;
    muted_until: string | null;
    pinned: boolean;
    archived: boolean;
    favorite: boolean;
    read_receipts: boolean;
    role?: "MEMBER" | "ADMIN";
    silenced_until?: string | null;
  };
  pinned: { id: string; preview: string; sender_nickname: string }[];
  reads: { user_id: string; delivered_at: string; read_at: string | null }[];
};

export type ChatListItem = {
  conversation_id: string;
  kind: ConversationKind;
  title: string;
  avatar_url: string | null;
  partner_id: string | null;
  partner_username: string | null;
  partner_role: Role | null;
  partner_availability: ShownAvailability | null;
  last_at: string | null;
  last_preview: string | null;
  last_sender_nickname: string | null;
  last_from_me: boolean | null;
  last_status: "sent" | "delivered" | "read" | null;
  unread: number;
  marked_unread: boolean;
  muted: boolean;
  pinned_at: string | null;
  archived: boolean;
  favorite: boolean;
};

export type Receipt = "pending" | "failed" | "sent" | "delivered" | "read";

/** Estado de uma mensagem minha a partir dos recibos (WhatsApp: lida quando todos leram). */
export function receiptOf(m: ChatMessage, reads: ConversationHeader["reads"], showRead: boolean): Receipt {
  if (m.local) return m.local;
  if (!reads.length) return "sent";
  const t = m.created_at;
  if (showRead && reads.every((r) => r.read_at && r.read_at >= t)) return "read";
  if (reads.every((r) => r.delivered_at >= t)) return "delivered";
  return "sent";
}

const TZ = "America/Sao_Paulo";
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const longDay = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "long" });
const longDayYear = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "2-digit" });
const hm = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export const dayKey = (iso: string) => dayKeyFmt.format(new Date(iso));
export const hourMinute = (iso: string) => hm.format(new Date(iso));

function daysAgo(iso: string, now = new Date()) {
  const a = Date.parse(dayKey(iso));
  const b = Date.parse(dayKey(now.toISOString()));
  return Math.round((b - a) / 86_400_000);
}

/** Separador do dia: Hoje, Ontem, dia da semana (até 6 dias) ou a data. */
export function dayLabel(iso: string) {
  const d = daysAgo(iso);
  if (d === 0) return "Hoje";
  if (d === 1) return "Ontem";
  if (d < 7) return weekday.format(new Date(iso)).replace(/^./, (c) => c.toUpperCase());
  return new Date(iso).getFullYear() === new Date().getFullYear() ? longDay.format(new Date(iso)) : longDayYear.format(new Date(iso));
}

/** Horário na lista de conversas: hora (hoje), Ontem, dia da semana ou data curta. */
export function listTime(iso: string) {
  const d = daysAgo(iso);
  if (d === 0) return hourMinute(iso);
  if (d === 1) return "Ontem";
  if (d < 7) return weekday.format(new Date(iso)).replace("-feira", "");
  return shortDate.format(new Date(iso));
}

/** Mensagens seguidas da mesma pessoa, no mesmo dia e com até 5 min entre elas, formam um bloco. */
export function sameRun(a: ChatMessage | undefined, b: ChatMessage | undefined) {
  if (!a || !b) return false;
  if (a.kind === "SYSTEM" || b.kind === "SYSTEM") return false;
  return a.sender.id === b.sender.id && dayKey(a.created_at) === dayKey(b.created_at) && Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < 5 * 60_000;
}

/** Junta listas de mensagens sem repetir (pelo id ou pelo client_id), em ordem. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  const byClient = new Map<string, string>();
  for (const m of current) {
    byId.set(m.id, m);
    if (m.client_id) byClient.set(m.client_id, m.id);
  }
  for (const m of incoming) {
    const localId = m.client_id ? byClient.get(m.client_id) : undefined;
    if (localId && localId !== m.id) byId.delete(localId);
    byId.set(m.id, m);
    if (m.client_id) byClient.set(m.client_id, m.id);
  }
  return [...byId.values()].sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1));
}

export const draftKey = (conv: string) => `braets:rascunho:${conv}`;

/** Links seguros: só http(s), abertos fora do app, sem passar dados de quem abriu. */
export const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
