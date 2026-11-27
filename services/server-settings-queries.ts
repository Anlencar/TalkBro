import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Permission } from "@/lib/permissions";
import type { Channel } from "@/types/models";

export interface SettingsRole {
  id: string;
  name: string;
  color: string | null;
  position: number;
  is_default: boolean;
  permissions: Permission[];
}

export interface SettingsMember {
  user_id: string;
  nickname: string | null;
  muted_until: string | null;
  joined_at: string;
  role_ids: string[];
  profile: { id: string; username: string; display_name: string | null; avatar_url: string | null };
}

export interface SettingsInvite {
  id: string;
  code: string;
  uses: number;
  max_uses: number | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
  inviter: { username: string; display_name: string | null } | null;
}

export interface SettingsBan {
  user_id: string;
  reason: string | null;
  created_at: string;
  profile: { username: string; display_name: string | null; avatar_url: string | null } | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  reason: string | null;
  created_at: string;
  expires_at: string | null;
  moderator: { username: string; display_name: string | null } | null;
  target: { username: string; display_name: string | null } | null;
}

export interface Overwrite {
  channel_id: string;
  role_id: string;
  allow: Permission[];
  deny: Permission[];
}

/** Tudo que a tela de configurações precisa. O RLS limita cada parte. */
export async function getServerSettingsData(serverId: string, userId: string) {
  const supabase = await createSupabaseServerClient();

  const [server, roles, perms, channels, members, memberRoles, invites, bans, audit, topPos, overwrites, emojis, emojiLimit] =
    await Promise.all([
    supabase
      .from("servers")
      .select("id, owner_id, name, description, icon_url, banner_url, is_public, member_count, vanity_code, created_at")
      .eq("id", serverId)
      .maybeSingle(),
    supabase.from("roles").select("id, name, color, position, is_default, role_permissions(permission)").eq("server_id", serverId),
    supabase.rpc("member_permissions", { p_server: serverId }),
    supabase
      .from("channels")
      .select("id, server_id, name, type, topic, category, position, is_private, last_message_at")
      .eq("server_id", serverId)
      .order("position"),
    supabase
      .from("server_members")
      .select("user_id, nickname, muted_until, joined_at, profile:profiles(id, username, display_name, avatar_url)")
      .eq("server_id", serverId)
      .order("joined_at")
      .limit(500),
    supabase.from("member_roles").select("user_id, role_id").eq("server_id", serverId),
    supabase
      .from("invitations")
      .select("id, code, uses, max_uses, expires_at, revoked_at, created_at, inviter:profiles(username, display_name)")
      .eq("server_id", serverId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("server_bans")
      .select("user_id, reason, created_at, profile:profiles!server_bans_user_id_fkey(username, display_name, avatar_url)")
      .eq("server_id", serverId)
      .order("created_at", { ascending: false }),
    supabase
      .from("moderation_actions")
      .select(
        "id, action, reason, created_at, expires_at, moderator:profiles!moderation_actions_moderator_id_fkey(username, display_name), target:profiles!moderation_actions_target_user_id_fkey(username, display_name)",
      )
      .eq("server_id", serverId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("member_top_position", { p_server: serverId }),
    supabase.from("channel_permission_overwrites").select("channel_id, role_id, allow, deny"),
    supabase
      .from("server_emojis")
      .select("id, name, animated, created_at, creator:profiles!server_emojis_created_by_fkey(username, display_name)")
      .eq("server_id", serverId)
      .order("created_at"),
    supabase.rpc("server_emoji_limit", { p_server: serverId }),
  ]);

  if (!server.data) return null;

  const rolesList: SettingsRole[] = ((roles.data ?? []) as unknown as (Omit<SettingsRole, "permissions"> & {
    role_permissions: { permission: Permission }[];
  })[])
    .map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      position: r.position,
      is_default: r.is_default,
      permissions: r.role_permissions.map((p) => p.permission),
    }))
    .sort((a, b) => b.position - a.position);

  const rolesByUser = new Map<string, string[]>();
  for (const mr of (memberRoles.data ?? []) as { user_id: string; role_id: string }[]) {
    rolesByUser.set(mr.user_id, [...(rolesByUser.get(mr.user_id) ?? []), mr.role_id]);
  }
  const channelIds = new Set(((channels.data ?? []) as Channel[]).map((c) => c.id));

  return {
    userId,
    server: server.data as {
      id: string;
      owner_id: string;
      name: string;
      description: string | null;
      icon_url: string | null;
      banner_url: string | null;
      is_public: boolean;
      member_count: number;
      vanity_code: string | null;
      created_at: string;
    },
    roles: rolesList,
    myPermissions: (perms.data ?? []) as Permission[],
    myTopPosition: (topPos.data as number | null) ?? -1,
    channels: (channels.data ?? []) as Channel[],
    members: ((members.data ?? []) as unknown as Omit<SettingsMember, "role_ids">[])
      .filter((m) => m.profile)
      .map((m) => ({ ...m, role_ids: rolesByUser.get(m.user_id) ?? [] })),
    invites: (invites.data ?? []) as unknown as SettingsInvite[],
    bans: (bans.data ?? []) as unknown as SettingsBan[],
    audit: (audit.data ?? []) as unknown as AuditEntry[],
    overwrites: ((overwrites.data ?? []) as Overwrite[]).filter((o) => channelIds.has(o.channel_id)),
    emojis: (emojis.data ?? []) as unknown as {
      id: string;
      name: string;
      animated: boolean;
      created_at: string;
      creator: { username: string; display_name: string | null } | null;
    }[],
    emojiLimit: typeof emojiLimit.data === "number" ? emojiLimit.data : 30,
  };
}

export type ServerSettingsData = NonNullable<Awaited<ReturnType<typeof getServerSettingsData>>>;
