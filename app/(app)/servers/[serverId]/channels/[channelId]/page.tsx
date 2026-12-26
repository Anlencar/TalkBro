import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatView } from "@/components/chat/chat-view";
import { PinnedButton } from "@/components/chat/pinned-button";
import { TwoPane } from "@/components/layout/two-pane";
import { MemberList } from "@/components/servers/member-list";
import { ServerSidebar } from "@/components/servers/server-sidebar";
import { EmptyState } from "@/components/ui/empty-state";
import { VoiceRoom } from "@/components/voice/voice-room";
import { CHANNEL_ICONS } from "@/lib/channel-icons";
import { hasPermission, type Permission } from "@/lib/permissions";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { getChannelChatData } from "@/services/chat-queries";
import { BOOST_LEVELS, boostLevel } from "@/lib/shop";
import {
  getProfile,
  getServerBoostCount,
  getServerChannels,
  getServerEmojis,
  getServerMembers,
  isUuid,
} from "@/services/queries";
import { channelScope, type ChatPermissions } from "@/types/chat";

type Params = Promise<{ serverId: string; channelId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { serverId, channelId } = await params;
  if (!isUuid(serverId) || !isUuid(channelId)) return {};
  const channel = (await getServerChannels(serverId)).find((c) => c.id === channelId);
  return { title: channel ? channel.name : "Canal" };
}

export default async function ChannelPage({ params }: { params: Params }) {
  const { serverId, channelId } = await params;
  if (!isUuid(serverId) || !isUuid(channelId)) notFound();

  // RLS: só retorna canais que o usuário pode ver
  const channel = (await getServerChannels(serverId)).find((c) => c.id === channelId);
  if (!channel) notFound();

  const Icon = CHANNEL_ICONS[channel.type];
  const header = (
    <>
      <Icon className="h-5 w-5 shrink-0 text-faint" aria-hidden />
      <h1 className="truncate font-semibold">{channel.name}</h1>
      {channel.topic && (
        <p className="hidden truncate border-l border-line pl-3 text-sm text-muted sm:block">{channel.topic}</p>
      )}
      {channel.type === "text" && (
        <div className="ml-auto">
          <PinnedButton channelId={channel.id} />
        </div>
      )}
    </>
  );

  if (channel.type !== "text") {
    const voiceUser = (await getCurrentUser())!;
    const vSupabase = await createSupabaseServerClient();
    const [vProfile, vPerms, boosts] = await Promise.all([
      getProfile(voiceUser.id),
      vSupabase.rpc("channel_permissions", { p_channel: channel.id }),
      getServerBoostCount(serverId),
    ]);
    if (!vProfile) notFound();
    const perms = (vPerms.data ?? []) as Permission[];

    return (
      <TwoPane sidebar={<ServerSidebar serverId={serverId} />} aside={<MemberList serverId={serverId} />} header={header} fill>
        {hasPermission(perms, "connect_voice") ? (
          <VoiceRoom
            key={channel.id}
            serverId={serverId}
            channelId={channel.id}
            channelName={channel.name}
            type={channel.type}
            me={{ id: vProfile.id, name: vProfile.display_name || vProfile.username, avatarUrl: vProfile.avatar_url }}
            canSpeak={hasPermission(perms, "speak")}
            canVideo={hasPermission(perms, "video")}
            audioKbps={BOOST_LEVELS[boostLevel(boosts)]!.audioKbps}
          />
        ) : (
          <EmptyState
            className="min-h-full"
            title="Sem acesso à sala"
            description="Você não tem permissão para conectar neste canal de voz."
          />
        )}
      </TwoPane>
    );
  }

  const user = (await getCurrentUser())!;
  const supabase = await createSupabaseServerClient();
  const [profile, members, initial, permsRes, memberRow, serverEmojis] = await Promise.all([
    getProfile(user.id),
    getServerMembers(serverId, 200),
    getChannelChatData(channel.id, user.id),
    supabase.rpc("channel_permissions", { p_channel: channel.id }),
    supabase.from("server_members").select("muted_until").eq("server_id", serverId).eq("user_id", user.id).maybeSingle(),
    getServerEmojis(serverId),
  ]);
  if (!profile) notFound();

  const perms = (permsRes.data ?? []) as Permission[];
  const mutedUntil = (memberRow.data as { muted_until: string | null } | null)?.muted_until;
  const muted = !!mutedUntil && new Date(mutedUntil) > new Date();

  const permissions: ChatPermissions = {
    canSend: hasPermission(perms, "send_messages"),
    canAttach: hasPermission(perms, "attach_files"),
    canReact: hasPermission(perms, "add_reactions"),
    canPin: hasPermission(perms, "pin_messages") || hasPermission(perms, "manage_messages"),
    canManageMessages: hasPermission(perms, "manage_messages"),
    sendBlockedReason: muted
      ? `Você está silenciado neste servidor até ${new Date(mutedUntil!).toLocaleString("pt-BR")}.`
      : "Você não tem permissão para enviar mensagens neste canal.",
  };

  const me = { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: profile.avatar_url };
  const memberProfiles = members.map((m) => ({
    id: m.profile.id,
    username: m.profile.username,
    display_name: m.nickname || m.profile.display_name,
    avatar_url: m.profile.avatar_url,
    avatar_decoration: m.profile.avatar_decoration,
    decoration_meta: m.profile.decoration_meta,
    name_style: m.profile.name_style,
    premium_until: m.profile.premium_until,
    is_bot: m.profile.is_bot,
  }));

  return (
    <TwoPane sidebar={<ServerSidebar serverId={serverId} />} aside={<MemberList serverId={serverId} />} header={header} fill>
      <ChatView
        key={channel.id}
        serverEmojis={serverEmojis}
        scope={channelScope(channel.id)}
        initial={initial}
        me={me}
        members={memberProfiles}
        permissions={permissions}
        placeholder={`Conversar em #${channel.name}`}
        welcome={{
          title: `Bem-vindo a #${channel.name}!`,
          description: `Este é o começo do canal #${channel.name}.`,
        }}
      />
    </TwoPane>
  );
}
