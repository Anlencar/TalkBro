// Tipos de domínio usados pela UI. Para tipos completos gerados a partir
// do banco, rode `npm run db:types` (gera types/database.generated.ts).

export type PresenceStatus = "online" | "idle" | "dnd" | "invisible";
export type ChannelType = "text" | "voice" | "video";

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  accent_color: string | null;
  bio: string | null;
  custom_status: string | null;
  presence: PresenceStatus;
  pronouns?: string | null;
  avatar_decoration?: string | null;
  profile_effect?: string | null;
  name_style?: string | null;
  premium_until?: string | null;
  creator_until?: string | null;
  decoration_meta?: unknown;
  effect_meta?: unknown;
  /** ID público (9 dígitos) para adicionar amigos */
  public_id?: number | string | null;
  /** Cores do "Sobre mim" (Imperador) */
  bio_color?: string | null;
  bio_color2?: string | null;
  is_bot?: boolean;
  created_at: string;
}

export interface Server {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  banner_url: string | null;
  is_public: boolean;
  is_official?: boolean;
  member_count: number;
  created_at: string;
}

export interface Channel {
  id: string;
  server_id: string;
  name: string;
  type: ChannelType;
  topic: string | null;
  category: string | null;
  position: number;
  is_private: boolean;
  last_message_at: string | null;
}

export interface Role {
  id: string;
  server_id: string;
  name: string;
  color: string | null;
  position: number;
  is_default: boolean;
}

export interface ServerMember {
  server_id: string;
  user_id: string;
  nickname: string | null;
  muted_until: string | null;
  joined_at: string;
  profile: Profile;
  role_ids: string[];
}
