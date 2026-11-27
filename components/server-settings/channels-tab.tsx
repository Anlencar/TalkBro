"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, TextAreaField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { CHANNEL_ICONS } from "@/lib/channel-icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ServerSettingsData } from "@/services/server-settings-queries";
import type { Channel, ChannelType } from "@/types/models";
import { Toggle } from "./overview-tab";
import { useAction } from "./use-action";

const TYPE_LABEL: Record<ChannelType, string> = { text: "Texto", voice: "Voz", video: "Vídeo" };

export function ChannelsTab({ data }: { data: ServerSettingsData }) {
  const supabase = getSupabaseBrowserClient();
  const { run } = useAction();
  const [editing, setEditing] = useState<Channel | "new" | null>(null);
  const [toDelete, setToDelete] = useState<Channel | null>(null);
  const channels = [...data.channels].sort((a, b) => a.position - b.position);

  const move = (c: Channel, dir: -1 | 1) => {
    const idx = channels.findIndex((x) => x.id === c.id);
    const other = channels[idx + dir];
    if (!other) return;
    void run("move", async () => {
      const a = other.position === c.position ? c.position + dir : other.position;
      const r1 = await supabase.from("channels").update({ position: a }).eq("id", c.id);
      if (r1.error) return r1;
      return await supabase.from("channels").update({ position: c.position }).eq("id", other.id);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Crie canais de texto, voz e vídeo, organize por categoria e controle quem vê.</p>
        <Button onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" /> Criar canal
        </Button>
      </div>

      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {channels.map((c, i) => {
          const Icon = CHANNEL_ICONS[c.type];
          return (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <Icon className="h-5 w-5 shrink-0 text-faint" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate font-medium">
                  {c.name} {c.is_private && <Lock className="h-3.5 w-3.5 text-faint" aria-label="Privado" />}
                </p>
                <p className="truncate text-xs text-muted">
                  {TYPE_LABEL[c.type]}
                  {c.category ? ` · ${c.category}` : ""}
                  {c.topic ? ` · ${c.topic}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-0.5">
                <IconBtn label="Subir" disabled={i === 0} onClick={() => move(c, -1)}>
                  <ChevronUp className="h-4 w-4" />
                </IconBtn>
                <IconBtn label="Descer" disabled={i === channels.length - 1} onClick={() => move(c, 1)}>
                  <ChevronDown className="h-4 w-4" />
                </IconBtn>
                <IconBtn label="Editar" onClick={() => setEditing(c)}>
                  <Pencil className="h-4 w-4" />
                </IconBtn>
                <IconBtn label="Excluir" onClick={() => setToDelete(c)}>
                  <Trash2 className="h-4 w-4 text-danger" />
                </IconBtn>
              </div>
            </li>
          );
        })}
        {!channels.length && <li className="px-4 py-6 text-center text-sm text-muted">Nenhum canal ainda.</li>}
      </ul>

      {editing && (
        <ChannelEditor
          data={data}
          channel={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={`Excluir ${toDelete?.name ?? ""}?`} description="Todas as mensagens deste canal serão apagadas.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setToDelete(null)}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!toDelete) return;
              const ok = await run("delete", async () => await supabase.from("channels").delete().eq("id", toDelete.id), "Canal excluído.");
              if (ok) setToDelete(null);
            }}
          >
            Excluir canal
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ChannelEditor({ data, channel, onClose }: { data: ServerSettingsData; channel: Channel | null; onClose: () => void }) {
  const supabase = getSupabaseBrowserClient();
  const { run, busy } = useAction();
  const [type, setType] = useState<ChannelType>(channel?.type ?? "text");
  const [name, setName] = useState(channel?.name ?? "");
  const [topic, setTopic] = useState(channel?.topic ?? "");
  const [category, setCategory] = useState(channel?.category ?? (type === "text" ? "Canais de texto" : "Canais de voz"));
  const [isPrivate, setIsPrivate] = useState(channel?.is_private ?? false);
  const roles = data.roles.filter((r) => !r.is_default);
  const initialAllowed = channel
    ? data.overwrites.filter((o) => o.channel_id === channel.id && o.allow.includes("view_channel")).map((o) => o.role_id)
    : [];
  const [allowed, setAllowed] = useState<Set<string>>(new Set(initialAllowed));
  const categories = [...new Set(data.channels.map((c) => c.category).filter((c): c is string => !!c))];

  const cleanName = type === "text" ? name.trim().toLowerCase().replace(/\s+/g, "-").replace(/[#@]/g, "") : name.trim().replace(/[#@]/g, "");

  const save = () =>
    run(
      "save",
      async () => {
        let id = channel?.id;
        if (channel) {
          const r = await supabase
            .from("channels")
            .update({ name: cleanName, topic: topic.trim() || null, category: category.trim() || null, is_private: isPrivate })
            .eq("id", channel.id);
          if (r.error) return r;
        } else {
          const position = Math.max(0, ...data.channels.map((c) => c.position)) + 1;
          // id gerado aqui: um canal privado pode não ser visível para quem cria (sem RETURNING)
          id = crypto.randomUUID();
          const r = await supabase
            .from("channels")
            .insert({
              id,
              server_id: data.server.id,
              name: cleanName,
              type,
              topic: topic.trim() || null,
              category: category.trim() || null,
              is_private: isPrivate,
              position,
            });
          if (r.error) return r;
        }
        // Canal privado: cargos liberados recebem "ver canal"
        if (id) {
          const toAdd = isPrivate ? [...allowed].filter((rid) => !initialAllowed.includes(rid)) : [];
          const toRemove = isPrivate ? initialAllowed.filter((rid) => !allowed.has(rid)) : initialAllowed;
          if (toAdd.length) {
            const r = await supabase
              .from("channel_permission_overwrites")
              .upsert(toAdd.map((role_id) => ({ channel_id: id!, role_id, allow: ["view_channel"], deny: [] })));
            if (r.error) return r;
          }
          if (toRemove.length) {
            const r = await supabase.from("channel_permission_overwrites").delete().eq("channel_id", id).in("role_id", toRemove);
            if (r.error) return r;
          }
        }
        return {};
      },
      channel ? "Canal atualizado!" : "Canal criado!",
    ).then((ok) => ok && onClose());

  return (
    <Modal open onClose={onClose} title={channel ? `Editar ${channel.name}` : "Criar canal"} className="max-w-lg">
      <div className="space-y-4">
        {!channel && (
          <div className="grid grid-cols-3 gap-2">
            {(["text", "voice", "video"] as ChannelType[]).map((t) => {
              const Icon = CHANNEL_ICONS[t];
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setType(t);
                    setCategory(t === "text" ? "Canais de texto" : "Canais de voz");
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-sm transition",
                    type === t ? "border-accent bg-accent/10 text-fg" : "border-line text-muted hover:border-faint",
                  )}
                >
                  <Icon className="h-5 w-5" /> {TYPE_LABEL[t]}
                </button>
              );
            })}
          </div>
        )}
        <Field
          label="Nome do canal"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          placeholder={type === "text" ? "bate-papo" : "Sala da galera"}
          hint={type === "text" && name ? `Vai ficar: #${cleanName}` : undefined}
        />
        <Field
          label="Categoria"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          maxLength={48}
          list="talkbro-categories"
          placeholder="Canais de texto"
        />
        <datalist id="talkbro-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {type === "text" && (
          <TextAreaField label="Tópico" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={1024} placeholder="Sobre o que é este canal?" />
        )}

        <div className="rounded-2xl border border-line p-4">
          <div className="flex items-center gap-3">
            <Lock className="h-5 w-5 text-faint" />
            <div className="flex-1">
              <p className="text-sm font-medium">Canal privado</p>
              <p className="text-xs text-muted">Só os cargos escolhidos (e administradores) veem este canal.</p>
            </div>
            <Toggle checked={isPrivate} onChange={setIsPrivate} label="Canal privado" />
          </div>
          {isPrivate && (
            <div className="mt-3 flex flex-wrap gap-2">
              {roles.length === 0 && <p className="text-xs text-muted">Crie cargos na aba Cargos para liberar o acesso.</p>}
              {roles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    setAllowed((prev) => {
                      const next = new Set(prev);
                      if (next.has(r.id)) next.delete(r.id);
                      else next.add(r.id);
                      return next;
                    })
                  }
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition",
                    allowed.has(r.id) ? "border-accent bg-accent/15 text-fg" : "border-line text-muted",
                  )}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: r.color ?? "#a1a1aa" }} />
                  {r.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} loading={busy === "save"} disabled={!cleanName}>
            {channel ? "Salvar" : "Criar canal"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
