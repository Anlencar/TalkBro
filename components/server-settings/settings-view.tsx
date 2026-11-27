"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Ban, Hash, LayoutDashboard, Rocket, ScrollText, Shield, Smile, Ticket, Users, X } from "lucide-react";
import { BoostPanel } from "@/components/servers/boost-panel";
import { hasPermission, type Permission } from "@/lib/permissions";
import { SETTINGS_TAB_NEEDS, type SettingsTabId } from "@/lib/server-settings-tabs";
import { cn } from "@/lib/utils";
import type { ServerSettingsData } from "@/services/server-settings-queries";
import { ChannelsTab } from "./channels-tab";
import { EmojisTab } from "./emojis-tab";
import { AuditTab, BansTab, InvitesTab } from "./lists-tabs";
import { MembersTab } from "./members-tab";
import { OverviewTab } from "./overview-tab";
import { RolesTab } from "./roles-tab";

type TabId = SettingsTabId;

const TABS: { id: TabId; label: string; icon: typeof Users; needs: Permission[] }[] = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard, needs: SETTINGS_TAB_NEEDS.overview },
  { id: "boosts", label: "Impulsos", icon: Rocket, needs: SETTINGS_TAB_NEEDS.boosts },
  { id: "emojis", label: "Emojis", icon: Smile, needs: SETTINGS_TAB_NEEDS.emojis },
  { id: "roles", label: "Cargos", icon: Shield, needs: SETTINGS_TAB_NEEDS.roles },
  { id: "channels", label: "Canais", icon: Hash, needs: SETTINGS_TAB_NEEDS.channels },
  { id: "members", label: "Membros", icon: Users, needs: SETTINGS_TAB_NEEDS.members },
  { id: "invites", label: "Convites", icon: Ticket, needs: SETTINGS_TAB_NEEDS.invites },
  { id: "bans", label: "Banimentos", icon: Ban, needs: SETTINGS_TAB_NEEDS.bans },
  { id: "audit", label: "Registro", icon: ScrollText, needs: SETTINGS_TAB_NEEDS.audit },
];

function allowedSettingsTabs(perms: Permission[]) {
  return TABS.filter((t) => t.needs.some((p) => hasPermission(perms, p)));
}

export function SettingsView({ data }: { data: ServerSettingsData }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tabs = allowedSettingsTabs(data.myPermissions);
  const current = tabs.find((t) => t.id === params.get("tab")) ?? tabs[0];
  if (!current) return null;

  const select = (id: TabId) => router.replace(`${pathname}?tab=${id}`, { scroll: false });

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <nav
        aria-label="Configurações do servidor"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-3 md:w-60 md:flex-col md:overflow-visible md:border-b-0 md:border-r md:p-4"
      >
        <p className="hidden px-3 pb-2 text-[11px] font-bold uppercase tracking-wide text-faint md:block">{data.server.name}</p>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => select(t.id)}
            aria-current={current.id === t.id ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition",
              current.id === t.id ? "bg-accent text-white shadow-glow" : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
          <div className="mb-6 flex items-center justify-between gap-3">
            <h1 className="font-display text-2xl font-extrabold">{current.label}</h1>
            <Link
              href={`/servers/${data.server.id}`}
              className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm text-muted transition hover:border-fg hover:text-fg"
              aria-label="Fechar configurações"
            >
              <X className="h-4 w-4" /> Fechar
            </Link>
          </div>
          {current.id === "overview" && <OverviewTab data={data} />}
          {current.id === "boosts" && <BoostPanel serverId={data.server.id} serverName={data.server.name} />}
          {current.id === "emojis" && <EmojisTab data={data} />}
          {current.id === "roles" && <RolesTab data={data} />}
          {current.id === "channels" && <ChannelsTab data={data} />}
          {current.id === "members" && <MembersTab data={data} />}
          {current.id === "invites" && <InvitesTab data={data} />}
          {current.id === "bans" && <BansTab data={data} />}
          {current.id === "audit" && <AuditTab data={data} />}
        </div>
      </div>
    </div>
  );
}
