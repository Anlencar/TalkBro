import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Settings } from "lucide-react";
import { TwoPane } from "@/components/layout/two-pane";
import { ServerSidebar } from "@/components/servers/server-sidebar";
import { SettingsView } from "@/components/server-settings/settings-view";
import { canOpenServerSettings } from "@/lib/server-settings-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { getCurrentUser } from "@/lib/supabase/server";
import { isUuid } from "@/services/queries";
import { getServerSettingsData } from "@/services/server-settings-queries";

export const metadata: Metadata = { title: "Configurações do servidor" };

export default async function ServerSettingsPage({ params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params;
  if (!isUuid(serverId)) notFound();
  const user = (await getCurrentUser())!;

  const data = await getServerSettingsData(serverId, user.id);
  if (!data) notFound();

  return (
    <TwoPane
      sidebar={<ServerSidebar serverId={serverId} />}
      fill
      header={
        <>
          <Settings className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Configurações · {data.server.name}</h1>
        </>
      }
    >
      {!canOpenServerSettings(data.myPermissions) ? (
        <EmptyState className="min-h-full" title="Sem acesso" description="Você não tem permissão para configurar este servidor." />
      ) : (
        <Suspense>
          <SettingsView data={data} />
        </Suspense>
      )}
    </TwoPane>
  );
}
