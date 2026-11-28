import "server-only";

import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Permission } from "@/lib/permissions";
import type { Channel, Profile, Server } from "@/types/models";

const PROFILE_COLUMNS =
  "id, username, display_name, avatar_url, banner_url, accent_color, bio, custom_status, presence, pronouns, avatar_decoration, profile_effect, name_style, premium_until, creator_until, decoration_meta, effect_meta, public_id, bio_color, bio_color2, is_bot, created_at";

export const getProfile = cache(async (userId: string): Promise<Profile | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
  return (data as Profile | null) ?? null;
});

/** Servidores dos quais o usuário é membro, na ordem de entrada. */
export const getMyServers = cache(async (userId: string): Promise<Server[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("server_members")
    .select("joined_at, server:servers(id, owner_id, name, description, icon_url, banner_url, is_public, member_count, created_at)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true });
  if (error || !data) return [];
  return data
    .map((row) => (row as unknown as { server: Server | null }).server)
    .filter((s): s is Server => !!s);
});

export const getServer = cache(async (serverId: string): Promise<Server | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("servers")
    .select("id, owner_id, name, description, icon_url, banner_url, is_public, is_official, member_count, created_at")
    .eq("id", serverId)
    .maybeSingle();
  return (data as Server | null) ?? null;
});

/** Canais visíveis (o RLS já filtra canais privados sem acesso). */
export const getServerChannels = cache(async (serverId: string): Promise<Channel[]> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("channels")
    .select("id, server_id, name, type, topic, category, position, is_private, last_message_at")
    .eq("server_id", serverId)
    .order("position", { ascending: true });
  return (data as Channel[] | null) ?? [];
});

export const getMyServerPermissions = cache(async (serverId: string): Promise<Permission[]> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("member_permissions", { p_server: serverId });
  return (data as Permission[] | null) ?? [];
});

export interface MemberListItem {
  user_id: string;
  nickname: string | null;
  profile: Pick<
    Profile,
        | "id"
    | "username"
    | "display_name"
    | "avatar_url"
    | "presence"
    | "custom_status"
    | "banner_url"
    | "bio"
    | "accent_color"
    | "pronouns"
    | "avatar_decoration"
    | "profile_effect"
    | "name_style"
    | "premium_until"
    | "decoration_meta"
    | "effect_meta"
    | "is_bot"
    | "public_id"
    | "bio_color"
    | "bio_color2"
  >;
}

export const getServerMembers = cache(async (serverId: string, limit = 100): Promise<MemberListItem[]> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("server_members")
    .select(
      "user_id, nickname, profile:profiles(id, username, display_name, avatar_url, presence, custom_status, banner_url, bio, accent_color, pronouns, avatar_decoration, profile_effect, name_style, premium_until, decoration_meta, effect_meta, is_bot, public_id, bio_color, bio_color2)",
    )
    .eq("server_id", serverId)
    .order("joined_at", { ascending: true })
    .limit(limit);
  return ((data ?? []) as unknown as MemberListItem[]).filter((m) => !!m.profile);
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID_RE.test(v);

/** Emojis personalizados do servidor (RLS: só membros). */
export const getServerEmojis = cache(async (serverId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("server_emojis")
    .select("id, name, animated")
    .eq("server_id", serverId)
    .order("created_at", { ascending: true });
  return (data ?? []) as { id: string; name: string; animated: boolean }[];
});

/** Quantidade de impulsos ativos do servidor. */
export const getServerBoostCount = cache(async (serverId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("server_boost_count", { p_server: serverId });
  return typeof data === "number" ? data : 0;
});

/** Categorias de canais do servidor (podem estar vazias). */
export const getServerCategories = cache(async (serverId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("server_categories")
    .select("id, name, position")
    .eq("server_id", serverId)
    .order("position")
    .order("created_at");
  return (data ?? []) as { id: string; name: string; position: number }[];
});

/** O usuário logado é administrador do TalkBro? */
export const getIsPlatformAdmin = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("is_platform_admin");
  return data === true;
});
