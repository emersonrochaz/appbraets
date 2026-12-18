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
  deleted?: boolean;
  bio: string | null;
  instagram: string | null;
  external_link: string | null;
  status_text: string | null;
  status_expires_at: string | null;
  availability: Availability;
  show_online: boolean;
  show_birthday: boolean;
  username_changed_at: string | null;
};

export type Availability = "ONLINE" | "AWAY" | "DND" | "INVISIBLE" | "PLAYING";
/** O que os outros veem: OFFLINE quando a pessoa não está com o app aberto. */
export type ShownAvailability = Availability | "OFFLINE";

export const AVAILABILITY_LABEL: Record<ShownAvailability, string> = {
  ONLINE: "Online",
  AWAY: "Ausente",
  DND: "Não perturbe",
  INVISIBLE: "Invisível",
  PLAYING: "Jogando Sunday City",
  OFFLINE: "Offline",
};

export const AVAILABILITY_COLOR: Record<ShownAvailability, string> = {
  ONLINE: "#2CD3C4",
  AWAY: "#FFC83D",
  DND: "#FF7A6B",
  INVISIBLE: "#9E92C4",
  PLAYING: "#7C3AED",
  OFFLINE: "#6B5F92",
};

/** Perfil visto na Social (profile_details). */
export type ProfileDetails = {
  id: string;
  username: string;
  nickname: string;
  avatar_url: string | null;
  role: Role;
  group_name: string | null;
  server_mod_access: boolean;
  birthday: string | null;
  bio: string | null;
  instagram: string | null;
  external_link: string | null;
  game_tag: string;
  status_text: string | null;
  status_expires_at: string | null;
  availability: ShownAvailability | null;
  visits_total: number;
  new_visits: number | null;
  posts_total: number;
  friends_total: number;
  friendship: "me" | "none" | "friends" | "sent" | "received";
  friend_requests: number | null;
  pending_testimonials: number | null;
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

export type PostVisibility = "ALL" | "FRIENDS" | "ME";
export const VISIBILITY_LABEL: Record<PostVisibility, string> = {
  ALL: "Todos",
  FRIENDS: "Só amigos",
  ME: "Só eu",
};

export type Friendship = "me" | "none" | "friends" | "sent" | "received";

/** Publicação como o banco devolve (post_json), com os links assinados das fotos. */
export type Post = {
  id: string;
  caption: string | null;
  visibility: PostVisibility;
  created_at: string;
  edited_at: string | null;
  pinned: boolean;
  author: PublicUser;
  media: { path: string; width: number | null; height: number | null; url?: string }[];
  likes: number;
  liked: boolean;
  comments: number;
  tags: { username: string; nickname: string }[];
};
