import { Crown } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { getServer, getServerMembers } from "@/services/queries";

/**
 * Lista de membros. O status "online de verdade" virá do Realtime Presence
 * (etapa de mensagens); por ora mostramos o status escolhido pelo usuário,
 * tratando "invisível" como offline para os outros.
 */
export async function MemberList({ serverId }: { serverId: string }) {
  const [server, members] = await Promise.all([getServer(serverId), getServerMembers(serverId)]);

  return (
    <div className="p-3">
      <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wide text-faint">
        Membros — {server?.member_count ?? members.length}
      </p>
      <ul className="space-y-0.5">
        {members.map((m) => {
          const p = m.profile;
          const presence = p.presence === "invisible" ? "offline" : p.presence;
          return (
            <li key={m.user_id} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-surface-2">
              <Avatar src={p.avatar_url} alt="" size={32} presence={presence} />
              <div className="min-w-0">
                <p className="flex items-center gap-1 truncate text-sm font-medium text-fg">
                  {m.nickname || p.display_name || p.username}
                  {server?.owner_id === m.user_id && (
                    <Crown className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Dono do servidor" />
                  )}
                </p>
                {p.custom_status && <p className="truncate text-xs text-muted">{p.custom_status}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
