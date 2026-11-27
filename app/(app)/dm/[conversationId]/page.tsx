import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatView } from "@/components/chat/chat-view";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { Avatar } from "@/components/ui/avatar";
import { DmCallButtons, DmCallPanel } from "@/components/voice/dm-call";
import { getCurrentUser } from "@/lib/supabase/server";
import { getDmChatData, getDmPeer } from "@/services/chat-queries";
import { getProfile, isUuid } from "@/services/queries";
import { dmScope, type ChatPermissions } from "@/types/chat";
import type { PresenceStatus } from "@/types/models";

type Params = Promise<{ conversationId: string }>;

export const metadata: Metadata = { title: "Mensagens diretas" };

export default async function DmPage({ params }: { params: Params }) {
  const { conversationId } = await params;
  if (!isUuid(conversationId)) notFound();

  const user = (await getCurrentUser())!;
  // RLS: só participantes enxergam a conversa
  const [peer, profile] = await Promise.all([getDmPeer(conversationId, user.id), getProfile(user.id)]);
  if (!peer || !profile) notFound();

  const initial = await getDmChatData(conversationId, user.id);
  const peerName = peer.display_name || peer.username;
  const presence: PresenceStatus | "offline" =
    peer.presence === "invisible" ? "offline" : (peer.presence as PresenceStatus);

  // O banco recusa o envio se houver bloqueio entre os dois (mensagem amigável no erro)
  const permissions: ChatPermissions = {
    canSend: true,
    canAttach: true,
    canReact: false,
    canPin: false,
    canManageMessages: false,
  };

  const me = { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: profile.avatar_url };
  const peerProfile = { id: peer.id, username: peer.username, display_name: peer.display_name, avatar_url: peer.avatar_url };

  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      fill
      header={
        <>
          <Avatar src={peer.avatar_url} alt="" size={28} presence={presence} />
          <h1 className="truncate font-semibold">{peerName}</h1>
          <span className="hidden truncate text-sm text-muted sm:inline">@{peer.username}</span>
          <DmCallButtons conversationId={conversationId} peerName={peerName} />
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <DmCallPanel
          conversationId={conversationId}
          peerName={peerName}
          me={{ id: profile.id, name: profile.display_name || profile.username, avatarUrl: profile.avatar_url }}
        />
        <div className="flex min-h-0 flex-1 flex-col">
      <ChatView
        key={conversationId}
        scope={dmScope(conversationId)}
        initial={initial}
        me={me}
        members={[peerProfile, me]}
        permissions={permissions}
        placeholder={`Conversar com @${peer.username}`}
        welcome={{
          title: peerName,
          description: `Este é o começo da sua conversa privada com @${peer.username}.`,
        }}
      />
        </div>
      </div>
    </TwoPane>
  );
}
