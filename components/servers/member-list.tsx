import { getServer, getServerMembers } from "@/services/queries";
import { MemberItem } from "./member-item";

/**
 * Lista de membros. O status mostrado é o escolhido pelo usuário;
 * "invisível" aparece como offline para os outros.
 */
export async function MemberList({ serverId }: { serverId: string }) {
  const [server, members] = await Promise.all([getServer(serverId), getServerMembers(serverId, 200)]);

  return (
    <div className="p-3">
      <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wide text-faint">
        Membros — {server?.member_count ?? members.length}
      </p>
      <ul className="space-y-0.5">
        {members.map((m) => (
          <MemberItem
            key={m.user_id}
            userId={m.user_id}
            name={m.nickname || m.profile.display_name || m.profile.username}
            username={m.profile.username}
            avatarUrl={m.profile.avatar_url}
            presence={m.profile.presence === "invisible" ? "offline" : m.profile.presence}
            customStatus={m.profile.custom_status}
            bannerUrl={m.profile.banner_url}
            bio={m.profile.bio}
            accentColor={m.profile.accent_color}
            pronouns={m.profile.pronouns ?? null}
            decoration={m.profile.avatar_decoration}
            effect={m.profile.profile_effect}
            nameStyle={m.profile.name_style}
            premiumUntil={m.profile.premium_until}
            decorationMeta={m.profile.decoration_meta}
            effectMeta={m.profile.effect_meta}
            isOwner={server?.owner_id === m.user_id}
          />
        ))}
      </ul>
    </div>
  );
}
