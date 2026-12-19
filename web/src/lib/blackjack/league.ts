/** Tipos e rótulos da Liga BlackJack Bræts (dados vêm das RPCs league_* da migration 0024). */

export type SeasonStatus = "DRAFT" | "SCHEDULED" | "ACTIVE" | "REVIEW" | "SETTLED" | "CANCELLED";

export const SEASON_STATUS: Record<SeasonStatus, { label: string; tone: string }> = {
  DRAFT: { label: "Rascunho", tone: "bg-uva-clara text-texto-2" },
  SCHEDULED: { label: "Agendada", tone: "bg-mar/15 text-mar" },
  ACTIVE: { label: "Em andamento", tone: "bg-roxo text-white" },
  REVIEW: { label: "Em revisão", tone: "bg-sol/20 text-sol" },
  SETTLED: { label: "Encerrada", tone: "bg-sol text-tinta" },
  CANCELLED: { label: "Cancelada", tone: "bg-coral-escuro/30 text-coral" },
};

export type SeasonInfo = {
  id: string;
  name: string;
  status: SeasonStatus;
  starts_at: string;
  ends_at: string;
  timezone: string;
  prize_first: number;
  prize_second: number;
  prize_third: number;
  prize_mvp: number;
  prize_cap?: number;
  teams?: number;
  min_team_size?: number;
  eligibility_min_days?: number;
};

export type Category = { label: string; points: number; scope: "USER" | "TEAM"; period: "DAY" | "SEASON"; max: number; active: boolean };

export type AttemptSummary = {
  id: string;
  kind: "DAILY" | "STRATEGY" | "SIMULATOR";
  status: "OPEN" | "DONE" | "EXPIRED";
  correct: number | null;
  total: number;
  passed: boolean | null;
  expires_at: string;
};

export type TeamRow = {
  group_id: string;
  name: string;
  roster_size: number;
  eligible: boolean;
  individual: number;
  bonus: number;
  raw_total: number;
  index: number;
  completion: number;
  accuracy: number;
  position: number | null;
  tied: boolean;
  draw: number | null;
};

export type MemberRow = {
  user_id: string;
  group_id: string;
  username: string;
  nickname: string;
  avatar_url: string | null;
  role: string;
  active: boolean;
  points: number;
  passed: number;
  days: number;
  accuracy: number;
  completion: number;
  answered: number;
  eligible: boolean;
};

export type PlanLine = {
  category: "FIRST" | "SECOND" | "THIRD" | "MVP";
  group_id: string | null;
  team: string | null;
  amount: number;
  recipients: { user_id: string; nickname: string; amount: number }[];
};

export type Standings = {
  season: SeasonInfo | null;
  days?: number;
  teams: TeamRow[];
  members: MemberRow[];
  mvp: (Pick<MemberRow, "user_id" | "username" | "nickname" | "avatar_url" | "role" | "points" | "group_id"> & { tied: boolean }) | null;
  plan?: PlanLine[];
  plan_total?: number;
  needs_draw?: { team: boolean; mvp: boolean };
  hash?: string;
  seasons?: { id: string; name: string; status: SeasonStatus; starts_at: string }[];
  me?: string;
};

export type LeagueHome = {
  visible: boolean;
  enabled: boolean;
  is_admin?: boolean;
  live_tips: boolean;
  rules: unknown;
  timezone?: string;
  today?: string;
  categories?: Record<string, Category>;
  daily_min?: number;
  strategy_min?: number;
  season?: SeasonInfo | null;
  me?: { in_roster: boolean; group_id: string | null; group_name: string | null; points: number; days: number; eligible: boolean; accuracy: number | null };
  team?: TeamRow | null;
  mvp?: Standings["mvp"];
  daily?: AttemptSummary | null;
  strategy?: AttemptSummary | null;
  sim_points_today?: number;
  sim_correct_today?: number;
  sim_done_today?: number;
};

export const CATEGORY_ORDER = ["DAILY_CHALLENGE", "SIMULATOR_DECISION", "STRATEGY_CHALLENGE", "EDU_EVENT", "TEAM_MISSION", "TEAM_GOAL"];

export const PLAN_LABEL: Record<PlanLine["category"], string> = { FIRST: "1º lugar", SECOND: "2º lugar", THIRD: "3º lugar", MVP: "MVP" };

export const BADGES: Record<string, { name: string; icon: string; how: string }> = {
  ROYALTY: { name: "Realeza Bræts", icon: "👑", how: "Fazer parte da equipe campeã de uma temporada" },
  CARD_MASTER: { name: "Mestre das Cartas", icon: "🎯", how: "Atingir a meta de acerto nos desafios de uma temporada" },
  DIAMOND: { name: "Diamond Player", icon: "💎", how: "Ser o MVP de uma temporada" },
  TEAM_PLAYER: { name: "Team Player", icon: "🤝", how: "Completar uma missão coletiva com a equipe" },
  HALL_OF_FAME: { name: "Hall da Fama", icon: "🏛️", how: "Conquistar 3 títulos de equipe campeã" },
  BJ_ELITE: { name: "Blackjack Elite", icon: "♠️", how: "Concluir a meta de desafios aprovados" },
};

export type Badge = { code: string; season: string | null; awarded_at: string; title_until: string | null; title_active: boolean };

export const pct = (n: number | null | undefined) => `${Math.round((n ?? 0) * 100)}%`;
export const num = (n: number | string | null | undefined) =>
  Number(n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** Data e hora no fuso da temporada, com a sigla do fuso. */
export function seasonTime(iso: string, tz: string) {
  const d = new Date(iso);
  const s = d.toLocaleString("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const city = tz.split("/").pop()?.replace("_", " ");
  return `${s} (${city})`;
}
