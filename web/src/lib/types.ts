export type Role = "LEADER" | "ADMIN" | "MODERATOR" | "ACTIVE_MEMBER" | "WAITLIST";
export type ModTier = "TIER_0" | "TIER_1" | "TIER_2" | "TIER_3";

export type MyProfile = {
  id: string;
  name: string;
  username: string;
  email: string;
  birth_date: string;
  nickname: string;
  game_tag: string;
  avatar_url: string | null;
  role: Role;
  is_active: boolean;
  deactivated_by_self: boolean | null;
  gems_count: number;
  checkin_points: number;
  last_checkin_at: string | null;
  next_checkin_at: string | null;
  blackjack_group_id: string | null;
  group_name: string | null;
  server_mod_access: boolean;
  server_mod_tier: ModTier | null;
};

export type PublicUser = {
  id: string;
  username: string;
  nickname: string;
  avatar_url: string | null;
  role: Role;
};

export const ROLE_LABEL: Record<Role, string> = {
  LEADER: "Líder",
  ADMIN: "Admin",
  MODERATOR: "Moderador",
  ACTIVE_MEMBER: "Membro",
  WAITLIST: "Lista de Espera",
};

export const ROLE_COLOR: Record<Role, string> = {
  LEADER: "#FFC83D",
  ADMIN: "#FF9E6B",
  MODERATOR: "#5CC8FF",
  ACTIVE_MEMBER: "#B794FF",
  WAITLIST: "#A6A6BD",
};

export const TIER_LABEL: Record<ModTier, string> = {
  TIER_0: "Tier 0",
  TIER_1: "Tier 1",
  TIER_2: "Tier 2",
  TIER_3: "Tier 3",
};

export const TIER_DESCRIPTION: Record<ModTier, string> = {
  TIER_0: "Server Helper (estágio): advertência e mute de até 3 h",
  TIER_1: "Moderador Júnior: mute de até 12 h; ban só com aprovação do Tier 2+",
  TIER_2: "Moderador: ban permanente só com aprovação de CM (exceto spam e bots)",
  TIER_3: "Administrador / Head Mod: ban permanente com confirmação de CM",
};

export const isStaff = (r: Role) => r === "LEADER" || r === "ADMIN" || r === "MODERATOR";
export const isMemberRole = (r: Role) => r !== "WAITLIST";

type Powers = { role: Role; server_mod_access?: boolean | null };
/** Moderador SC: membro com acesso à Moderação Servidor. */
export const isScMod = (p: Powers) => p.role !== "WAITLIST" && !!p.server_mod_access;
/** Poderes de Líder: o Líder e o Moderador SC (0004). */
export const hasLeaderPowers = (p: Powers) => p.role === "LEADER" || isScMod(p);
/** Staff (Admin, eventos, equipes): cargos de staff e o Moderador SC. */
export const isStaffProfile = (p: Powers) => isStaff(p.role) || isScMod(p);
