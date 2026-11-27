"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Lock, Plus, Shield, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { hasPermission, PERMISSION_LABELS, PERMISSIONS, type Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { ServerSettingsData, SettingsRole } from "@/services/server-settings-queries";
import { Toggle } from "./overview-tab";
import { useAction } from "./use-action";

export const ROLE_COLORS = ["#8b5cf6", "#ec4899", "#f43f5e", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6", "#a1a1aa"];

const GROUPS: { title: string; perms: Permission[] }[] = [
  { title: "Geral", perms: ["administrator", "manage_server", "manage_channels", "manage_roles", "create_invites", "view_audit_log"] },
  { title: "Moderação", perms: ["manage_messages", "kick_members", "ban_members", "mute_members", "pin_messages"] },
  { title: "Texto", perms: ["view_channel", "send_messages", "attach_files", "add_reactions", "mention_everyone"] },
  { title: "Voz e vídeo", perms: ["connect_voice", "speak", "video"] },
];

export function RolesTab({ data }: { data: ServerSettingsData }) {
  const supabase = getSupabaseBrowserClient();
  const { run, busy } = useAction();
  const [selectedId, setSelectedId] = useState<string>(data.roles[0]?.id ?? "");
  const role = data.roles.find((r) => r.id === selectedId) ?? data.roles[0];

  const canManage = (r: SettingsRole) => r.position < data.myTopPosition && hasPermission(data.myPermissions, "manage_roles");

  const createRole = () =>
    run(
      "create",
      async () => {
        const position = Math.max(1, Math.min(data.myTopPosition - 1, 1));
        const { data: created, error } = await supabase
          .from("roles")
          .insert({ server_id: data.server.id, name: "Novo cargo", color: ROLE_COLORS[data.roles.length % ROLE_COLORS.length], position })
          .select("id")
          .single();
        if (created) setSelectedId(created.id as string);
        return { error };
      },
      "Cargo criado!",
    );

  const move = (r: SettingsRole, dir: 1 | -1) => {
    // data.roles está em ordem decrescente de posição
    const idx = data.roles.findIndex((x) => x.id === r.id);
    const other = data.roles[idx - dir];
    if (!other || other.is_default) return;
    let a = other.position;
    const b = r.position;
    if (a === b) a = dir === 1 ? b + 1 : Math.max(1, b - 1);
    void run("move", async () => {
      const r1 = await supabase.from("roles").update({ position: a }).eq("id", r.id);
      if (r1.error) return r1;
      return await supabase.from("roles").update({ position: b }).eq("id", other.id);
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      {/* Lista de cargos */}
      <div className="space-y-3">
        <Button className="w-full" onClick={() => void createRole()} loading={busy === "create"} disabled={!hasPermission(data.myPermissions, "manage_roles")}>
          <Plus className="h-4 w-4" /> Criar cargo
        </Button>
        <ul className="space-y-1">
          {data.roles.map((r, i) => (
            <li key={r.id}>
              <div
                className={cn(
                  "group flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition",
                  r.id === role?.id ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2",
                )}
              >
                <button type="button" onClick={() => setSelectedId(r.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: r.color ?? "#a1a1aa" }} />
                  <span className="truncate font-medium">{r.is_default ? "@todos (Membro)" : r.name}</span>
                  {!canManage(r) && <Lock className="h-3 w-3 shrink-0 text-faint" aria-label="Acima do seu cargo" />}
                </button>
                {!r.is_default && canManage(r) && (
                  <span className="hidden gap-0.5 group-hover:flex">
                    <button disabled={i === 0} onClick={() => move(r, 1)} aria-label="Subir" className="rounded p-0.5 hover:bg-surface-2 disabled:opacity-30">
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button onClick={() => move(r, -1)} aria-label="Descer" className="rounded p-0.5 hover:bg-surface-2">
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="px-1 text-xs text-faint">
          Cargos mais altos mandam nos de baixo. Você só gerencia cargos abaixo do seu e só concede permissões que você tem.
        </p>
      </div>

      {role && <RoleEditor key={role.id} role={role} data={data} editable={canManage(role)} />}
    </div>
  );
}

function RoleEditor({ role, data, editable }: { role: SettingsRole; data: ServerSettingsData; editable: boolean }) {
  const supabase = getSupabaseBrowserClient();
  const { run, busy } = useAction();
  const [name, setName] = useState(role.name);
  const [color, setColor] = useState(role.color ?? "#a1a1aa");
  const [perms, setPerms] = useState<Set<Permission>>(new Set(role.permissions));

  const dirtyInfo = name !== role.name || color !== (role.color ?? "#a1a1aa");
  const added = [...perms].filter((p) => !role.permissions.includes(p));
  const removed = role.permissions.filter((p) => !perms.has(p));
  const dirty = dirtyInfo || added.length > 0 || removed.length > 0;
  const iCanGrant = (p: Permission) => hasPermission(data.myPermissions, p) && (p !== "administrator" || data.myPermissions.includes("administrator"));

  const save = () =>
    run(
      "save",
      async () => {
        if (dirtyInfo && !role.is_default) {
          const r = await supabase.from("roles").update({ name: name.trim(), color }).eq("id", role.id);
          if (r.error) return r;
        } else if (dirtyInfo && role.is_default) {
          const r = await supabase.from("roles").update({ color }).eq("id", role.id);
          if (r.error) return r;
        }
        if (added.length) {
          const r = await supabase.from("role_permissions").insert(added.map((permission) => ({ role_id: role.id, permission })));
          if (r.error) return r;
        }
        if (removed.length) {
          const r = await supabase.from("role_permissions").delete().eq("role_id", role.id).in("permission", removed);
          if (r.error) return r;
        }
        return {};
      },
      "Cargo salvo!",
    );

  const memberCount = role.is_default ? data.members.length : data.members.filter((m) => m.role_ids.includes(role.id)).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: `${color}26`, color }}>
          <Shield className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-xl font-bold">{role.is_default ? "@todos (Membro)" : role.name}</h3>
          <p className="text-xs text-muted">
            {role.is_default ? "Permissões básicas de todo mundo no servidor." : `${memberCount} ${memberCount === 1 ? "membro" : "membros"}`}
          </p>
        </div>
        {!role.is_default && editable && (
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            loading={busy === "delete"}
            onClick={() => void run("delete", async () => await supabase.from("roles").delete().eq("id", role.id), "Cargo excluído.")}
          >
            <Trash2 className="h-4 w-4" /> Excluir
          </Button>
        )}
      </div>

      {!editable && (
        <p className="rounded-xl bg-warning/10 px-4 py-2.5 text-sm text-warning">
          Este cargo está no mesmo nível ou acima do seu, então você só pode visualizar.
        </p>
      )}

      <fieldset disabled={!editable} className="space-y-4">
        {!role.is_default && <Field label="Nome do cargo" value={name} onChange={(e) => setName(e.target.value)} maxLength={48} />}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Cor</p>
          <div className="flex flex-wrap items-center gap-2">
            {ROLE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={cn("h-8 w-8 rounded-full ring-offset-2 ring-offset-bg transition", color === c && "ring-2 ring-fg")}
                style={{ background: c }}
                aria-label={`Cor ${c}`}
              />
            ))}
            <label className="flex h-8 items-center gap-2 rounded-full border border-line px-2 text-xs text-muted">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-5 w-5 cursor-pointer rounded-full bg-transparent" />
              Personalizada
            </label>
          </div>
        </div>
      </fieldset>

      <div className="space-y-5">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{g.title}</p>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {g.perms
                .filter((p) => PERMISSIONS.includes(p))
                .map((p) => {
                  const canToggle = editable && iCanGrant(p);
                  return (
                    <li key={p} className="flex items-center gap-4 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{PERMISSION_LABELS[p].label}</p>
                        <p className="text-xs text-muted">{PERMISSION_LABELS[p].description}</p>
                      </div>
                      <Toggle
                        checked={perms.has(p)}
                        disabled={!canToggle}
                        label={PERMISSION_LABELS[p].label}
                        onChange={(v) =>
                          setPerms((prev) => {
                            const next = new Set(prev);
                            if (v) next.add(p);
                            else next.delete(p);
                            return next;
                          })
                        }
                      />
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>

      {dirty && editable && (
        <div className="sticky bottom-4 z-10 flex justify-end animate-slide-up">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-2xl">
            <span className="text-sm text-muted">Alterações não salvas</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setName(role.name);
                setColor(role.color ?? "#a1a1aa");
                setPerms(new Set(role.permissions));
              }}
            >
              Desfazer
            </Button>
            <Button size="sm" onClick={() => void save()} loading={busy === "save"}>
              Salvar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
