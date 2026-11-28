"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Lock, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Toggle } from "@/components/server-settings/overview-tab";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { CHANNEL_ICONS } from "@/lib/channel-icons";
import { friendlyError } from "@/lib/errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ChannelType } from "@/types/models";

const TYPE_LABEL: Record<ChannelType, { title: string; hint: string }> = {
  text: { title: "Texto", hint: "Mensagens, imagens, emojis" },
  voice: { title: "Voz", hint: "Conversar por voz e compartilhar tela" },
  video: { title: "Vídeo", hint: "Chamada com câmera" },
};

/** Criar canal sem sair da tela (igual à barra lateral do Discord). */
export function CreateChannelModal({
  open,
  onClose,
  serverId,
  categories,
  defaultCategory,
}: {
  open: boolean;
  onClose: () => void;
  serverId: string;
  categories: string[];
  defaultCategory?: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [type, setType] = useState<ChannelType>("text");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>(defaultCategory ?? "");
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setType("text");
      setName("");
      setIsPrivate(false);
      setCategory(defaultCategory ?? "");
    }
  }, [open, defaultCategory]);

  const cleanName =
    type === "text"
      ? name.trim().toLowerCase().replace(/\s+/g, "-").replace(/[#@]/g, "").slice(0, 100)
      : name.trim().replace(/[#@]/g, "").slice(0, 100);

  const create = async () => {
    if (!cleanName) return;
    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const { data: last } = await supabase
      .from("channels")
      .select("position")
      .eq("server_id", serverId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    // id gerado aqui: canal privado pode não ser visível para quem cria (sem RETURNING)
    const id = crypto.randomUUID();
    const { error } = await supabase.from("channels").insert({
      id,
      server_id: serverId,
      name: cleanName,
      type,
      category: category || null,
      is_private: isPrivate,
      position: ((last as { position: number } | null)?.position ?? 0) + 1,
    });
    setSaving(false);
    if (error) {
      toast.error("Não foi possível criar o canal", friendlyError(error));
      return;
    }
    toast.success(type === "text" ? `#${cleanName} criado!` : `${cleanName} criado!`);
    onClose();
    router.push(`/servers/${serverId}/channels/${id}`);
    router.refresh();
  };

  return (
    <Modal open={open} onClose={onClose} title="Criar canal" description={category ? `em ${category}` : undefined} className="max-w-md">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <fieldset className="space-y-2">
          <legend className="mb-1 text-[11px] font-bold uppercase tracking-wide text-faint">Tipo de canal</legend>
          {(["text", "voice", "video"] as ChannelType[]).map((t) => {
            const Icon = CHANNEL_ICONS[t];
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                aria-pressed={type === t}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition",
                  type === t ? "border-accent bg-accent/10" : "border-line hover:border-faint",
                )}
              >
                <Icon className="h-5 w-5 text-muted" />
                <span className="flex-1">
                  <span className="block text-sm font-semibold">{TYPE_LABEL[t].title}</span>
                  <span className="block text-xs text-muted">{TYPE_LABEL[t].hint}</span>
                </span>
                <span className={cn("h-4 w-4 rounded-full border-2", type === t ? "border-accent bg-accent" : "border-line")} />
              </button>
            );
          })}
        </fieldset>

        <Field
          label="Nome do canal"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          autoFocus
          placeholder={type === "text" ? "novo-canal" : "Sala da galera"}
          hint={type === "text" && name ? `Vai ficar: #${cleanName}` : undefined}
        />

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-faint">Categoria</span>
          <span className="relative block">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-11 w-full appearance-none rounded-xl border border-line bg-surface-2 px-3 pr-9 text-sm outline-none focus:border-accent"
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-faint" />
          </span>
        </label>

        <div className="flex items-center gap-3 rounded-2xl border border-line p-3">
          <Lock className="h-5 w-5 text-faint" />
          <div className="flex-1">
            <p className="text-sm font-medium">Canal privado</p>
            <p className="text-xs text-muted">Só administradores veem. Libere cargos depois em Configurações → Canais.</p>
          </div>
          <Toggle checked={isPrivate} onChange={setIsPrivate} label="Canal privado" />
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving} disabled={!cleanName}>
            Criar canal
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Criar ou renomear categoria. */
export function CategoryModal({
  open,
  onClose,
  serverId,
  category,
}: {
  open: boolean;
  onClose: () => void;
  serverId: string;
  /** Quando informado, renomeia */
  category?: { id: string; name: string } | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setName(category?.name ?? "");
  }, [open, category]);

  const save = async () => {
    const clean = name.trim().slice(0, 48);
    if (!clean) return;
    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    let error: { code?: string; message?: string } | null = null;
    if (category) {
      ({ error } = await supabase.rpc("rename_category", { p_category: category.id, p_name: clean }));
    } else {
      const { data: last } = await supabase
        .from("server_categories")
        .select("position")
        .eq("server_id", serverId)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      ({ error } = await supabase
        .from("server_categories")
        .insert({ server_id: serverId, name: clean, position: ((last as { position: number } | null)?.position ?? 0) + 1 }));
    }
    setSaving(false);
    if (error) {
      toast.error("Não deu certo", error.code === "23505" ? "Já existe uma categoria com esse nome." : friendlyError(error));
      return;
    }
    toast.success(category ? "Categoria renomeada!" : "Categoria criada!");
    onClose();
    router.refresh();
  };

  return (
    <Modal open={open} onClose={onClose} title={category ? "Renomear categoria" : "Criar categoria"} className="max-w-sm">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Nome da categoria" value={name} onChange={(e) => setName(e.target.value)} maxLength={48} autoFocus placeholder="Bate-papo" />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving} disabled={!name.trim()}>
            {category ? "Salvar" : "Criar categoria"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Cabeçalho de categoria na barra lateral: recolher, + criar canal e menu. */
export function CategoryHeader({
  serverId,
  name,
  categoryId,
  categories,
  canManage,
  collapsed,
  onToggle,
}: {
  serverId: string;
  name: string;
  categoryId: string | null;
  categories: string[];
  canManage: boolean;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const remove = async () => {
    setMenu(false);
    if (!categoryId) return;
    if (!window.confirm(`Apagar a categoria "${name}"? Os canais dela continuam existindo, só ficam sem categoria.`)) return;
    const { error } = await getSupabaseBrowserClient().rpc("delete_category", { p_category: categoryId });
    if (error) toast.error("Não deu certo", friendlyError(error));
    else {
      toast.success("Categoria apagada.");
      router.refresh();
    }
  };

  return (
    <div className="group relative mb-1 flex items-center gap-1 px-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-bold uppercase tracking-wide text-faint hover:text-fg"
      >
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", collapsed && "-rotate-90")} />
        <span className="truncate">{name}</span>
      </button>
      {canManage && (
        <>
          {categoryId && (
            <button
              type="button"
              onClick={() => setMenu((m) => !m)}
              className="rounded-md p-0.5 text-faint opacity-0 transition hover:text-fg focus:opacity-100 group-hover:opacity-100"
              aria-label={`Opções da categoria ${name}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-md p-0.5 text-faint transition hover:text-fg"
            aria-label={`Criar canal em ${name}`}
            title="Criar canal"
          >
            <Plus className="h-4 w-4" />
          </button>
        </>
      )}
      {menu && (
        <div
          ref={menuRef}
          role="menu"
          className="absolute right-6 top-6 z-30 w-44 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl animate-fade-in"
        >
          <button
            role="menuitem"
            onClick={() => {
              setMenu(false);
              setRenameOpen(true);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2"
          >
            Renomear <Pencil className="h-4 w-4" />
          </button>
          <button
            role="menuitem"
            onClick={() => void remove()}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-danger hover:bg-danger hover:text-white"
          >
            Apagar categoria <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
      <CreateChannelModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        serverId={serverId}
        categories={categories}
        defaultCategory={name}
      />
      {categoryId && (
        <CategoryModal
          open={renameOpen}
          onClose={() => setRenameOpen(false)}
          serverId={serverId}
          category={{ id: categoryId, name }}
        />
      )}
    </div>
  );
}
