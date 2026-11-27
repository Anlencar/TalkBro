import { hasPermission } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/supabase/server";
import { getUnreadChannelIds } from "@/services/chat-queries";
import { getMyServerPermissions, getServer, getServerChannels } from "@/services/queries";
import type { Channel } from "@/types/models";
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
  const [user, server, channels, perms] = await Promise.all([
    getCurrentUser(),
    getServer(serverId),
    getServerChannels(serverId),
    getMyServerPermissions(serverId),
  ]);
  if (!server) return null;
  const unread = user ? await getUnreadChannelIds(channels.filter((c) => c.type === "text"), user.id) : new Set<string>();

  return (
    <div className="flex flex-col">
      <ServerMenu
        serverId={server.id}
        serverName={server.name}
        canInvite={hasPermission(perms, "create_invites")}
        isOwner={server.owner_id === user?.id}
      />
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
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
