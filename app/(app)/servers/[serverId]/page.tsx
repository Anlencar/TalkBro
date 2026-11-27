import { notFound, redirect } from "next/navigation";
import { TwoPane } from "@/components/layout/two-pane";
import { ServerSidebar } from "@/components/servers/server-sidebar";
import { EmptyState } from "@/components/ui/empty-state";
import { getServer, getServerChannels, isUuid } from "@/services/queries";

export default async function ServerIndexPage({ params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params;
  if (!isUuid(serverId)) notFound();

  const server = await getServer(serverId);
  if (!server) notFound();

  const channels = await getServerChannels(serverId);
  const first = channels.find((c) => c.type === "text") ?? channels[0];
  if (first) redirect(`/servers/${serverId}/channels/${first.id}`);

  return (
    <TwoPane sidebar={<ServerSidebar serverId={serverId} />} header={<h1 className="truncate font-semibold">{server.name}</h1>}>
      <EmptyState
        className="min-h-full"
        title="Nenhum canal por aqui"
        description="Você ainda não tem acesso a nenhum canal deste servidor."
      />
    </TwoPane>
  );
}
