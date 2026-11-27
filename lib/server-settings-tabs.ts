import { hasPermission, type Permission } from "@/lib/permissions";

// Compartilhado entre servidor (página) e cliente (abas) — sem "use client".
export type SettingsTabId =
  | "overview"
  | "boosts"
  | "emojis"
  | "roles"
  | "channels"
  | "members"
  | "invites"
  | "bans"
  | "audit";

export const SETTINGS_TAB_NEEDS: Record<SettingsTabId, Permission[]> = {
  overview: ["manage_server"],
  boosts: ["manage_server"],
  emojis: ["manage_server"],
  roles: ["manage_roles"],
  channels: ["manage_channels"],
  members: ["manage_roles", "kick_members", "ban_members", "mute_members"],
  invites: ["manage_server"],
  bans: ["ban_members"],
  audit: ["view_audit_log"],
};

export function canOpenServerSettings(perms: readonly string[]) {
  return Object.values(SETTINGS_TAB_NEEDS).some((needs) => needs.some((p) => hasPermission(perms, p)));
}
