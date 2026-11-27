"use client";

import { Ban, Copy, ScrollText, Ticket, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ServerSettingsData } from "@/services/server-settings-queries";
import { useAction } from "./use-action";

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function Empty({ icon: Icon, text }: { icon: typeof Ticket; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted">
      <Icon className="h-6 w-6 text-faint" />
      {text}
    </div>
  );
}

export function InvitesTab({ data }: { data: ServerSettingsData }) {
  const supabase = getSupabaseBrowserClient();
  const { run } = useAction();
  const toast = useToast();
  const active = data.invites.filter(
    (i) => !i.revoked_at && (!i.expires_at || new Date(i.expires_at) > new Date()) && (i.max_uses == null || i.uses < i.max_uses),
  );
  if (!active.length) return <Empty icon={Ticket} text="Nenhum convite ativo. Crie um pelo menu do servidor → Convidar pessoas." />;

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {active.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-sm font-semibold">{i.code}</p>
            <p className="text-xs text-muted">
              por {i.inviter?.display_name || i.inviter?.username || "alguém"} · {i.uses}
              {i.max_uses ? `/${i.max_uses}` : ""} usos · {i.expires_at ? `expira ${fmt(i.expires_at)}` : "nunca expira"}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(`${window.location.origin}/invite/${i.code}`).catch(() => undefined);
              toast.success("Link copiado!");
            }}
          >
            <Copy className="h-4 w-4" /> Copiar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            onClick={() =>
              void run("revoke", async () => await supabase.from("invitations").update({ revoked_at: new Date().toISOString() }).eq("id", i.id), "Convite revogado.")
            }
          >
            <Trash2 className="h-4 w-4" /> Revogar
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function BansTab({ data }: { data: ServerSettingsData }) {
  const supabase = getSupabaseBrowserClient();
  const { run } = useAction();
  if (!data.bans.length) return <Empty icon={Ban} text="Ninguém banido. Paz total por aqui." />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {data.bans.map((b) => (
        <li key={b.user_id} className="flex items-center gap-3 px-4 py-3">
          <Avatar src={b.profile?.avatar_url} alt="" size={36} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{b.profile?.display_name || b.profile?.username || "Usuário"}</p>
            <p className="truncate text-xs text-muted">
              {fmt(b.created_at)}
              {b.reason ? ` · ${b.reason}` : ""}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void run("unban", async () => await supabase.rpc("unban_member", { p_server: data.server.id, p_user: b.user_id }), "Banimento removido.")
            }
          >
            Desbanir
          </Button>
        </li>
      ))}
    </ul>
  );
}

const ACTION_LABEL: Record<string, string> = {
  kick: "expulsou",
  ban: "baniu",
  unban: "desbaniu",
  mute: "silenciou",
  unmute: "tirou o silêncio de",
  delete_message: "apagou uma mensagem de",
  report_resolved: "resolveu uma denúncia",
};

export function AuditTab({ data }: { data: ServerSettingsData }) {
  if (!data.audit.length) return <Empty icon={ScrollText} text="Nenhuma ação de moderação registrada ainda." />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {data.audit.map((a) => (
        <li key={a.id} className="px-4 py-3 text-sm">
          <p>
            <strong>{a.moderator?.display_name || a.moderator?.username || "Sistema"}</strong>{" "}
            <span className="text-muted">{ACTION_LABEL[a.action] ?? a.action}</span>{" "}
            {a.target && <strong>{a.target.display_name || a.target.username}</strong>}
          </p>
          <p className="text-xs text-faint">
            {fmt(a.created_at)}
            {a.reason ? ` · ${a.reason}` : ""}
            {a.expires_at ? ` · até ${fmt(a.expires_at)}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
