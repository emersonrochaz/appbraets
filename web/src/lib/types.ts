export type Role = "LEADER" | "ADMIN" | "MODERATOR" | "ACTIVE_MEMBER" | "ALLY" | "WAITLIST";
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
  profile_audience: Audience;
  friends_list_visibility: PostVisibility;
  status_visibility: PostVisibility;
  messages_from: Audience;
  allow_gifts: boolean;
  allow_testimonials: boolean;
  muted_notifications: NotificationType[];
  unread_notifications: number;
  read_receipts: boolean;
  unread_chats: number;
};

/** Quem vê o perfil completo / quem pode mandar mensagem. */
export type Audience = "MEMBERS" | "FRIENDS";
export const AUDIENCE_LABEL: Record<Audience, string> = {
  MEMBERS: "Todos da Social",
  FRIENDS: "Só amigos",
};

export type NotificationType =
  | "FRIEND_REQUEST"
  | "FRIEND_ACCEPTED"
  | "POST_LIKE"
  | "POST_COMMENT"
  | "POST_TAG"
  | "GIFT"
  | "TESTIMONIAL"
  | "MESSAGE"
  | "CHAT_REPLY"
  | "CHAT_MENTION"
  | "GROUP_ADDED"
  | "OFFICIAL_EVENT_NEW"
  | "OFFICIAL_EVENT_CHANGED"
  | "OFFICIAL_EVENT_REMINDER"
  | "COMMENT_LIKE"
  | "WELCOME_BONUS"
  | "GIFT_PUBLIC"
  | "LEAGUE_PRIZE";

/** Avisos que a pessoa pode desligar em Configurações (o de boas-vindas não entra). */
export const NOTIFICATION_LABEL: Record<Exclude<NotificationType, "WELCOME_BONUS" | "LEAGUE_PRIZE">, string> = {
  FRIEND_REQUEST: "Pedidos de amizade",
  FRIEND_ACCEPTED: "Amizades aceitas",
  POST_LIKE: "Curtidas",
  POST_COMMENT: "Comentários",
  COMMENT_LIKE: "Curtidas nos meus comentários",
  POST_TAG: "Marcações",
  GIFT: "Presentes",
  GIFT_PUBLIC: "Presentes que outras pessoas mandam",
  TESTIMONIAL: "Depoimentos",
  MESSAGE: "Mensagens",
  CHAT_REPLY: "Respostas no chat",
  CHAT_MENTION: "Menções no chat (@você)",
  GROUP_ADDED: "Quando me adicionam a um grupo",
  OFFICIAL_EVENT_NEW: "Novos eventos do Sunday City no Mural",
  OFFICIAL_EVENT_CHANGED: "Mudanças nos eventos do Sunday City que marquei",
  OFFICIAL_EVENT_REMINDER: "Lembretes de eventos do Sunday City (15 min antes)",
};

export type AppNotification = {
  id: string;
  type: NotificationType;
  post_id: string | null;
  conversation_id: string | null;
  /** Avisos do Sunday City (Mural 2.0): sem pessoa autora, os campos actor_* vêm vazios. */
  official_event_id?: string | null;
  preview: string | null;
  created_at: string;
  read: boolean;
  actor_username: string | null;
  actor_nickname: string | null;
  actor_avatar_url: string | null;
  actor_role: Role | null;
  /** GIFT_PUBLIC: quem recebeu o presente. */
  gift_receiver_username?: string | null;
  gift_receiver_nickname?: string | null;
};

export type Story = {
  id: string;
  storage_path: string;
  width: number | null;
  height: number | null;
  caption: string | null;
  created_at: string;
  expires_at: string;
  seen: boolean;
  views: number | null;
  music?: Music | null;
  /** Minha reação a este story (emoji). */
  my_reaction?: string | null;
  /** Total de reações (só para o dono). */
  reactions?: number | null;
  url?: string;
};

export type StoryTrayItem = {
  user_id: string;
  username: string;
  nickname: string;
  avatar_url: string | null;
  role: Role;
  latest_at: string;
  has_unseen: boolean;
  is_me: boolean;
};

export type Highlight = { id: string; title: string; cover_path: string | null; items: number; cover_url?: string };

export type HighlightDetail = {
  id: string;
  title: string;
  owner_id: string;
  owner: { username: string; nickname: string; avatar_url: string | null; role: Role };
  items: { id: string; path: string; width: number | null; height: number | null; caption: string | null; added_at: string; url?: string }[];
};

export const HIGHLIGHT_SUGGESTIONS = ["Eventos", "Família", "Conquistas", "Viagens", "Memórias"];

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
  friends_total: number | null;
  /** Perfil só para amigos e quem vê não é amigo: só foto, nome e cargo. */
  limited: boolean;
  has_story: boolean;
  can_message: boolean;
  allow_gifts: boolean;
  allow_testimonials: boolean;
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
  ALLY: "Aliado",
  WAITLIST: "Lista de Espera",
};

export const ROLE_COLOR: Record<Role, string> = {
  LEADER: "#FFC83D",
  ADMIN: "#FF9E6B",
  MODERATOR: "#5CC8FF",
  ACTIVE_MEMBER: "#B794FF",
  ALLY: "#5EE6A8",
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
/** Membro da Família (Início, Mural, Eventos, BOX): nem Aliado nem Lista de Espera. */
export const isMemberRole = (r: Role) => r !== "WAITLIST" && r !== "ALLY";
/** Usa a Social (feed, perfis, stories, chat): todos menos a Lista de Espera. */
export const usesSocial = (r: Role) => r !== "WAITLIST";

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
  media: PostMedia[];
  likes: number;
  liked: boolean;
  comments: number;
  tags: { username: string; nickname: string }[];
  /** REEL = um vídeo em pé (0025). Antes da 0025 o banco não manda: vale POST. */
  kind?: "POST" | "REEL";
  music?: Music | null;
  /** Reel com música: o som original do vídeo fica mudo. */
  video_muted?: boolean;
  /** Eu estou marcado nesta publicação (posso tirar a marcação). */
  tagged_me?: boolean;
};

export type PostMedia = {
  path: string;
  width: number | null;
  height: number | null;
  type?: "IMAGE" | "VIDEO";
  /** Capa do vídeo (bucket posts). */
  poster?: string | null;
  duration?: number | null;
  /** Link assinado do arquivo (foto ou vídeo). */
  url?: string;
  /** Imagem para miniaturas: a foto, ou a capa do vídeo. */
  thumb?: string;
};

/** Trecho de música (prévia oficial de 30 s do catálogo do iTunes). */
export type Music = {
  track_id: string;
  title: string;
  artist?: string;
  cover?: string;
  preview: string;
  url?: string;
  /** Segundo da prévia onde o trecho começa. */
  start?: number;
};
