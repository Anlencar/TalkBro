"use client";

import { useMemo, useState } from "react";
import { Crown, Gavel, MicOff, Search, Shield, UserX } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { hasPermission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { ServerSettingsData, SettingsMember } from "@/services/server-settings-queries";
import { useAction } from "./use-action";

type Dialog = { kind: "roles" | "kick" | "ban" | "mute"; member: SettingsMember } | null;

const MUTE_OPTIONS = [
  { label: "10 minutos", minutes: 10 },
  { label: "1 hora", minutes: 60 },
  { label: "1 dia", minutes: 1440 },
  { label: "1 semana", minutes: 10080 },
];

export function MembersTab({ data }: { data: ServerSettingsData }) {
  const supabase = getSupabaseBrowserClient();
  const { run, busy } = useAction();
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [reason, setReason] = useState("");
  const [deleteHours, setDeleteHours] = useState(0);

  const p = data.myPermissions;
  const rolesById = useMemo(() => new Map(data.roles.map((r) => [r.id, r])), [data.roles]);
  const topOf = (m: SettingsMember) =>
    m.user_id === data.server.owner_id ? Infinity : Math.max(0, ...m.role_ids.map((id) => rolesById.get(id)?.position ?? 0));
  const canTarget = (m: SettingsMember) => m.user_id !== data.userId && m.user_id !== data.server.owner_id && topOf(m) < data.myTopPosition;

  const filtered = data.members.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      m.profile.username.toLowerCase().includes(q) ||
      (m.profile.display_name ?? "").toLowerCase().includes(q) ||
      (m.nickname ?? "").toLowerCase().includes(q)
    );
  });

  const close = () => {
    setDialog(null);
    setReason("");
    setDeleteHours(0);
  };

  const toggleRole = (m: SettingsMember, roleId: string, on: boolean) =>
    run(`role-${roleId}`, async () =>
      on
        ? await supabase.from("member_roles").insert({ server_id: data.server.id, user_id: m.user_id, role_id: roleId })
        : await supabase.from("member_roles").delete().match({ user_id: m.user_id, role_id: roleId }),
    );

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 focus-within:border-accent">
        <Search className="h-4 w-4 text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Buscar entre ${data.members.length} membros`}
          className="h-11 flex-1 bg-transparent text-sm outline-none"
        />
      </label>

      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {filtered.map((m) => {
          const muted = m.muted_until && new Date(m.muted_until) > new Date();
          return (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Avatar src={m.profile.avatar_url} alt="" size={36} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate font-medium">
                  {m.nickname || m.profile.display_name || m.profile.username}
                  {m.user_id === data.server.owner_id && <Crown className="h-3.5 w-3.5 text-warning" aria-label="Dono" />}
                  {muted && <MicOff className="h-3.5 w-3.5 text-danger" aria-label="Silenciado" />}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <span className="text-xs text-faint">@{m.profile.username}</span>
                  {m.role_ids.map((id) => {
                    const r = rolesById.get(id);
                    if (!r) return null;
                    return (
                      <span
                        key={id}
                        className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{ background: `${r.color ?? "#a1a1aa"}22`, color: r.color ?? undefined }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: r.color ?? "#a1a1aa" }} />
                        {r.name}
                      </span>
                    );
                  })}
                </div>
              </div>
              {canTarget(m) || (hasPermission(p, "manage_roles") && m.user_id === data.userId) ? (
                <div className="flex gap-1">
                  {hasPermission(p, "manage_roles") && (
                    <ActionBtn label="Cargos" onClick={() => setDialog({ kind: "roles", member: m })}>
                      <Shield className="h-4 w-4" />
                    </ActionBtn>
                  )}
                  {canTarget(m) && hasPermission(p, "mute_members") && (
                    <ActionBtn
                      label={muted ? "Tirar silêncio" : "Silenciar"}
                      active={!!muted}
                      onClick={() =>
                        muted
                          ? void run("unmute", async () => await supabase.rpc("unmute_member", { p_server: data.server.id, p_user: m.user_id }), "Silêncio removido.")
                          : setDialog({ kind: "mute", member: m })
                      }
                    >
                      <MicOff className="h-4 w-4" />
                    </ActionBtn>
                  )}
                  {canTarget(m) && hasPermission(p, "kick_members") && (
                    <ActionBtn label="Expulsar" onClick={() => setDialog({ kind: "kick", member: m })}>
                      <UserX className="h-4 w-4" />
                    </ActionBtn>
                  )}
                  {canTarget(m) && hasPermission(p, "ban_members") && (
                    <ActionBtn label="Banir" danger onClick={() => setDialog({ kind: "ban", member: m })}>
                      <Gavel className="h-4 w-4" />
                    </ActionBtn>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* Cargos do membro */}
      {dialog?.kind === "roles" && (
        <Modal open onClose={close} title={`Cargos de ${dialog.member.profile.display_name || dialog.member.profile.username}`}>
          <ul className="space-y-1">
            {data.roles
              .filter((r) => !r.is_default)
              .map((r) => {
                const member = data.members.find((x) => x.user_id === dialog.member.user_id) ?? dialog.member;
                const has = member.role_ids.includes(r.id);
                const locked = r.position >= data.myTopPosition || r.permissions.some((perm) => !hasPermission(p, perm));
                return (
                  <li key={r.id}>
                    <label className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5", locked ? "opacity-50" : "cursor-pointer hover:bg-surface-2")}>
                      <input
                        type="checkbox"
                        checked={has}
                        disabled={locked || busy === `role-${r.id}`}
                        onChange={(e) => void toggleRole(member, r.id, e.target.checked)}
                        className="h-4 w-4 accent-[var(--tb-accent)]"
                      />
                      <span className="h-3 w-3 rounded-full" style={{ background: r.color ?? "#a1a1aa" }} />
                      <span className="flex-1 text-sm">{r.name}</span>
                      {locked && <span className="text-[11px] text-faint">acima de você</span>}
                    </label>
                  </li>
                );
              })}
            {data.roles.filter((r) => !r.is_default).length === 0 && (
              <p className="text-sm text-muted">Crie cargos na aba Cargos primeiro.</p>
            )}
          </ul>
        </Modal>
      )}

      {/* Silenciar */}
      {dialog?.kind === "mute" && (
        <Modal open onClose={close} title={`Silenciar ${dialog.member.profile.display_name || dialog.member.profile.username}`} description="A pessoa não poderá enviar mensagens, reagir nem falar em salas de voz.">
          <div className="space-y-4">
            <Field label="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            <div className="grid grid-cols-2 gap-2">
              {MUTE_OPTIONS.map((o) => (
                <Button
                  key={o.minutes}
                  variant="secondary"
                  loading={busy === `mute-${o.minutes}`}
                  onClick={async () => {
                    const ok = await run(
                      `mute-${o.minutes}`,
                      async () =>
                        await supabase.rpc("mute_member", {
                          p_server: data.server.id,
                          p_user: dialog.member.user_id,
                          p_minutes: o.minutes,
                          p_reason: reason || null,
                        }),
                      "Membro silenciado.",
                    );
                    if (ok) close();
                  }}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Expulsar / Banir */}
      {(dialog?.kind === "kick" || dialog?.kind === "ban") && (
        <Modal
          open
          onClose={close}
          title={`${dialog.kind === "kick" ? "Expulsar" : "Banir"} ${dialog.member.profile.display_name || dialog.member.profile.username}?`}
          description={
            dialog.kind === "kick"
              ? "A pessoa sai do servidor, mas pode voltar com um novo convite."
              : "A pessoa sai do servidor e não pode voltar até ser desbanida."
          }
        >
          <div className="space-y-4">
            <Field label="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            {dialog.kind === "ban" && (
              <label className="block space-y-1.5">
                <span className="text-xs font-bold uppercase tracking-wide text-muted">Apagar mensagens recentes</span>
                <select
                  value={deleteHours}
                  onChange={(e) => setDeleteHours(Number(e.target.value))}
                  className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm"
                >
                  <option value={0}>Não apagar</option>
                  <option value={1}>Última hora</option>
                  <option value={24}>Últimas 24 horas</option>
                  <option value={168}>Últimos 7 dias</option>
                </select>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                loading={busy === "mod"}
                onClick={async () => {
                  const ok = await run(
                    "mod",
                    async () =>
                      dialog.kind === "kick"
                        ? await supabase.rpc("kick_member", { p_server: data.server.id, p_user: dialog.member.user_id, p_reason: reason || null })
                        : await supabase.rpc("ban_member", {
                            p_server: data.server.id,
                            p_user: dialog.member.user_id,
                            p_reason: reason || null,
                            p_delete_hours: deleteHours,
                          }),
                    dialog.kind === "kick" ? "Membro expulso." : "Membro banido.",
                  );
                  if (ok) close();
                }}
              >
                {dialog.kind === "kick" ? "Expulsar" : "Banir"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ActionBtn({
  label,
  onClick,
  danger,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "rounded-lg p-2 transition",
        danger ? "text-danger hover:bg-danger/10" : active ? "bg-danger/10 text-danger" : "text-muted hover:bg-surface-2 hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
