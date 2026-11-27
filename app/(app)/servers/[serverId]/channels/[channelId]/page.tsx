import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TwoPane } from "@/components/layout/two-pane";
import { CHANNEL_ICONS } from "@/components/servers/channel-link";
import { MemberList } from "@/components/servers/member-list";
import { ServerSidebar } from "@/components/servers/server-sidebar";
import { EmptyState } from "@/components/ui/empty-state";
import { getServerChannels, isUuid } from "@/services/queries";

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

  return (
    <TwoPane
      sidebar={<ServerSidebar serverId={serverId} />}
      aside={<MemberList serverId={serverId} />}
      header={
        <>
          <Icon className="h-5 w-5 shrink-0 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">{channel.name}</h1>
          {channel.topic && (
            <p className="hidden truncate border-l border-line pl-3 text-sm text-muted sm:block">{channel.topic}</p>
          )}
        </>
      }
    >
      {/* Etapa 3: histórico paginado, envio em tempo real, reações, anexos etc.
          Etapa 6: interface de voz/vídeo (WebRTC). Até lá, não simulamos nada. */}
      <EmptyState
        className="min-h-full"
        title={channel.type === "text" ? `Bem-vindo a #${channel.name}` : channel.name}
        description={
          channel.type === "text"
            ? "O chat em tempo real deste canal entra na próxima etapa de desenvolvimento."
            : "As chamadas de voz e vídeo entram em uma etapa dedicada, com WebRTC e servidores STUN/TURN."
        }
      />
    </TwoPane>
  );
}
