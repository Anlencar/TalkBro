import { getDmList } from "@/services/chat-queries";
import { getPendingFriendCount } from "@/services/social-queries";
import { getIsPlatformAdmin } from "@/services/queries";
import type { PresenceStatus } from "@/types/models";
import { DmLink } from "./dm-link";
import { HomeNavLink } from "./home-nav-link";

export async function HomeSidebar() {
  const [dms, pending, isAdmin] = await Promise.all([getDmList(), getPendingFriendCount(), getIsPlatformAdmin()]);

  return (
    <div className="flex flex-col gap-1 p-2">
      <HomeNavLink pendingFriends={pending} isAdmin={isAdmin} />

      <p className="mt-4 px-2 text-[11px] font-bold uppercase tracking-wide text-faint">Mensagens diretas</p>
      {dms.length === 0 ? (
        <p className="px-2 py-2 text-xs text-muted">
          Adicione amigos ou clique em alguém na lista de membros de um servidor para conversar.
        </p>
      ) : (
        <nav aria-label="Mensagens diretas" className="flex flex-col gap-0.5">
          {dms.map((d) => (
            <DmLink
              key={d.conversation_id}
              conversationId={d.conversation_id}
              name={d.other.display_name || d.other.username}
              avatarUrl={d.other.avatar_url}
              presence={d.other.presence === "invisible" || !d.other.presence ? "offline" : (d.other.presence as PresenceStatus)}
              unread={d.unread_count}
            />
          ))}
        </nav>
      )}
    </div>
  );
}
