import { hasPermission } from "@/lib/permissions";
import { canOpenServerSettings } from "@/lib/server-settings-tabs";
import { getCurrentUser } from "@/lib/supabase/server";
import { getUnreadChannelIds } from "@/services/chat-queries";
import { boostLevel } from "@/lib/shop";
import {
  getMyServerPermissions,
  getServer,
  getServerBoostCount,
  getServerCategories,
  getServerChannels,
} from "@/services/queries";
import type { Channel } from "@/types/models";
import { VoiceWatch } from "@/components/voice/voice-participants";
import { ChannelTree, type ChannelGroup } from "./channel-tree";
import { ServerMenu } from "./server-menu";

/** Sem categoria primeiro; depois as categorias na ordem salva (inclusive vazias). */
function buildGroups(channels: Channel[], categories: { id: string; name: string }[]): ChannelGroup[] {
  const byName = new Map<string, ChannelGroup>();
  const loose: Channel[] = [];
  for (const cat of categories) byName.set(cat.name.toLowerCase(), { name: cat.name, categoryId: cat.id, channels: [] });
  for (const c of channels) {
    if (!c.category) {
      loose.push(c);
      continue;
    }
    const key = c.category.toLowerCase();
    if (!byName.has(key)) byName.set(key, { name: c.category, categoryId: null, channels: [] });
    byName.get(key)!.channels.push(c);
  }
  return [{ name: null, categoryId: null, channels: loose }, ...byName.values()];
}

export async function ServerSidebar({ serverId }: { serverId: string }) {
  const [user, server, channels, perms, boosts, categories] = await Promise.all([
    getCurrentUser(),
    getServer(serverId),
    getServerChannels(serverId),
    getMyServerPermissions(serverId),
    getServerBoostCount(serverId),
    getServerCategories(serverId),
  ]);
  const canManage = hasPermission(perms, "manage_channels");
  if (!server) return null;
  const unread = user ? await getUnreadChannelIds(channels.filter((c) => c.type === "text"), user.id) : new Set<string>();

  return (
    <div className="flex flex-col">
      <ServerMenu
        serverId={server.id}
        serverName={server.name}
        bannerUrl={server.banner_url}
        canInvite={hasPermission(perms, "create_invites")}
        canSettings={canOpenServerSettings(perms)}
        canManageChannels={canManage}
        isOfficial={!!server.is_official}
        categories={categories.map((c) => c.name)}
        isOwner={server.owner_id === user?.id}
        boostLevel={boostLevel(boosts)}
      />
      <VoiceWatch channelIds={channels.filter((c) => c.type !== "text").map((c) => c.id)} />
      <nav aria-label="Canais" className="space-y-4 p-2 pt-3">
        <ChannelTree
          serverId={server.id}
          groups={buildGroups(channels, categories)}
          unread={[...unread]}
          canManage={canManage}
        />
      </nav>
    </div>
  );
}
