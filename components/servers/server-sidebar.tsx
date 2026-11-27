import { hasPermission } from "@/lib/permissions";
import { canOpenServerSettings } from "@/lib/server-settings-tabs";
import { getCurrentUser } from "@/lib/supabase/server";
import { getUnreadChannelIds } from "@/services/chat-queries";
import { boostLevel } from "@/lib/shop";
import { getMyServerPermissions, getServer, getServerBoostCount, getServerChannels } from "@/services/queries";
import type { Channel } from "@/types/models";
import { VoiceParticipants, VoiceWatch } from "@/components/voice/voice-participants";
import { ChannelLink } from "./channel-link";
import { ServerMenu } from "./server-menu";

function groupByCategory(channels: Channel[]) {
  const groups = new Map<string, Channel[]>();
  for (const c of channels) {
    const key = c.category ?? "";
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.entries()];
}

export async function ServerSidebar({ serverId }: { serverId: string }) {
  const [user, server, channels, perms, boosts] = await Promise.all([
    getCurrentUser(),
    getServer(serverId),
    getServerChannels(serverId),
    getMyServerPermissions(serverId),
    getServerBoostCount(serverId),
  ]);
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
        canManageChannels={hasPermission(perms, "manage_channels")}
        isOwner={server.owner_id === user?.id}
        boostLevel={boostLevel(boosts)}
      />
      <VoiceWatch channelIds={channels.filter((c) => c.type !== "text").map((c) => c.id)} />
      <nav aria-label="Canais" className="space-y-4 p-2 pt-3">
        {channels.length === 0 && <p className="px-2 text-xs text-muted">Nenhum canal visível para você.</p>}
        {groupByCategory(channels).map(([category, list]) => (
          <div key={category || "sem-categoria"}>
            {category && (
              <p className="mb-1 px-2 text-[11px] font-bold uppercase tracking-wide text-faint">{category}</p>
            )}
            <ul className="space-y-0.5">
              {list.map((c) => (
                <li key={c.id}>
                  <ChannelLink serverId={server.id} channel={c} unread={unread.has(c.id)} />
                  {c.type !== "text" && <VoiceParticipants channelId={c.id} />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
