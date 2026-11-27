"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Copy, Globe, Link2, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, TextAreaField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { initials } from "@/lib/utils";
import type { ServerSettingsData } from "@/services/server-settings-queries";
import { ImagePicker } from "./image-picker";
import { useAction } from "./use-action";

const VANITY_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

export function OverviewTab({ data }: { data: ServerSettingsData }) {
  const s = data.server;
  const isOwner = s.owner_id === data.userId;
  const { run, busy } = useAction();
  const toast = useToast();
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();

  const [name, setName] = useState(s.name);
  const [description, setDescription] = useState(s.description ?? "");
  const [icon, setIcon] = useState(s.icon_url);
  const [banner, setBanner] = useState(s.banner_url);
  const [isPublic, setIsPublic] = useState(s.is_public);
  const [vanity, setVanity] = useState(s.vanity_code ?? "");
  const [vanityState, setVanityState] = useState<"idle" | "checking" | "ok" | "taken" | "invalid">("idle");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");

  const dirty =
    name !== s.name ||
    description !== (s.description ?? "") ||
    icon !== s.icon_url ||
    banner !== s.banner_url ||
    isPublic !== s.is_public ||
    vanity !== (s.vanity_code ?? "");

  // Checa a disponibilidade do link personalizado enquanto digita
  useEffect(() => {
    const v = vanity.trim().toLowerCase();
    if (!v || v === (s.vanity_code ?? "")) return setVanityState("idle");
    if (!VANITY_RE.test(v)) return setVanityState("invalid");
    setVanityState("checking");
    const t = setTimeout(async () => {
      const { data: ok } = await supabase.rpc("is_vanity_available", { p_code: v, p_server: s.id });
      setVanityState(ok ? "ok" : "taken");
    }, 400);
    return () => clearTimeout(t);
  }, [vanity, s.id, s.vanity_code, supabase]);

  const save = () =>
    run(
      "save",
      async () => {
        if (vanityState === "taken" || vanityState === "invalid") throw new Error("Escolha outro link personalizado.");
        if (vanityState === "checking") throw new Error("Aguarde a verificação do link.");
        return await supabase
          .from("servers")
          .update({
            name: name.trim(),
            description: description.trim() || null,
            icon_url: icon,
            banner_url: banner,
            is_public: isPublic,
            vanity_code: vanity.trim().toLowerCase() || null,
          })
          .eq("id", s.id);
      },
      "Servidor atualizado!",
    );

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const vanityUrl = `${origin}/invite/${vanity.trim().toLowerCase()}`;

  return (
    <div className="space-y-8">
      {/* Prévia do cartão do servidor */}
      <div className="overflow-hidden rounded-3xl border border-line bg-surface">
        <div className="relative aspect-[4/1] bg-gradient-to-br from-accent/70 via-accent-strong/40 to-transparent">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {banner && <img src={banner} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="flex items-end gap-4 px-5 pb-5">
          <span className="-mt-10 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[28px] border-4 border-surface bg-surface-2 text-xl font-bold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {icon ? <img src={icon} alt="" className="h-full w-full object-cover" /> : initials(name || "?")}
          </span>
          <div className="min-w-0 pb-1">
            <p className="truncate font-display text-xl font-extrabold">{name || "Sem nome"}</p>
            <p className="text-xs text-muted">
              {s.member_count} {s.member_count === 1 ? "membro" : "membros"} · {isPublic ? "Comunidade pública" : "Privado"}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
        <ImagePicker
          label="Ícone"
          hint="PNG, JPG, GIF ou WebP (animado vale!). Até 10 MB."
          value={icon}
          bucket="server-assets"
          folder={s.id}
          shape="square"
          onChange={setIcon}
          fallback={<span className="text-xl font-bold">{initials(name || "?")}</span>}
        />
        <ImagePicker
          label="Banner"
          hint="Proporção recomendada 3:1. GIF animado é aceito. Até 10 MB."
          value={banner}
          bucket="server-assets"
          folder={s.id}
          shape="banner"
          onChange={setBanner}
        />
      </div>

      <div className="grid gap-4">
        <Field label="Nome do servidor" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
        <TextAreaField
          label="Descrição"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          placeholder="Conte do que se trata a comunidade (aparece na descoberta e nos convites)."
        />
      </div>

      {/* Comunidade */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-start gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Globe className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <h3 className="font-semibold">Transformar em comunidade</h3>
            <p className="text-sm text-muted">
              Comunidades aparecem em <strong>Descobrir</strong> e qualquer pessoa pode entrar sem convite.
            </p>
          </div>
          <Toggle checked={isPublic} onChange={setIsPublic} label="Comunidade pública" />
        </div>
      </section>

      {/* Link personalizado */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-start gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Link2 className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h3 className="font-semibold">
                Link personalizado <span className="ml-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] text-success">grátis</span>
              </h3>
              <p className="text-sm text-muted">Um convite fixo e fácil de lembrar, que nunca expira.</p>
            </div>
            <div className="flex items-center overflow-hidden rounded-xl border border-line bg-surface-2 focus-within:border-accent">
              <span className="hidden shrink-0 pl-3 text-sm text-faint sm:block">{origin.replace(/^https?:\/\//, "")}/invite/</span>
              <input
                value={vanity}
                onChange={(e) =>
                  setVanity(
                    e.target.value
                      .normalize("NFD")
                      .replace(/[\u0300-\u036f]/g, "")
                      .toLowerCase()
                      .replace(/[\s_]+/g, "-")
                      .replace(/[^a-z0-9-]/g, "")
                      .replace(/-{2,}/g, "-"),
                  )
                }
                maxLength={32}
                placeholder="minha-galera"
                className="h-11 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
                aria-label="Link personalizado"
              />
              <span className="pr-3">
                {vanityState === "checking" && <Loader2 className="h-4 w-4 animate-spin text-faint" />}
                {vanityState === "ok" && <Check className="h-4 w-4 text-success" />}
                {(vanityState === "taken" || vanityState === "invalid") && <X className="h-4 w-4 text-danger" />}
              </span>
            </div>
            <p className="text-xs text-faint">
              {vanityState === "taken"
                ? "Esse link já está em uso ou é reservado. Tente outro."
                : vanityState === "invalid"
                  ? "Use de 3 a 32 caracteres (letras, números ou hífen), sem começar ou terminar com hífen."
                  : "Letras minúsculas, números e hífen."}
            </p>
            {s.vanity_code && vanity === s.vanity_code && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(vanityUrl).catch(() => undefined);
                  toast.success("Link copiado!");
                }}
              >
                <Copy className="h-4 w-4" /> Copiar link
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Salvar */}
      <div className="sticky bottom-4 z-10 flex justify-end">
        <div className={dirty ? "animate-slide-up" : "hidden"}>
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-2xl">
            <span className="text-sm text-muted">Você tem alterações não salvas</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setName(s.name);
                setDescription(s.description ?? "");
                setIcon(s.icon_url);
                setBanner(s.banner_url);
                setIsPublic(s.is_public);
                setVanity(s.vanity_code ?? "");
              }}
            >
              Desfazer
            </Button>
            <Button size="sm" onClick={() => void save()} loading={busy === "save"} disabled={name.trim().length < 2}>
              Salvar
            </Button>
          </div>
        </div>
      </div>

      {isOwner && (
        <section className="rounded-2xl border border-danger/40 p-5">
          <h3 className="font-semibold text-danger">Zona de perigo</h3>
          <p className="mt-1 text-sm text-muted">Excluir o servidor apaga canais, mensagens e cargos para sempre.</p>
          <Button variant="danger" size="sm" className="mt-3" onClick={() => setDeleteOpen(true)}>
            Excluir servidor
          </Button>
        </section>
      )}

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Excluir ${s.name}?`}
        description="Essa ação não pode ser desfeita. Digite o nome do servidor para confirmar."
      >
        <div className="space-y-4">
          <Field label="Nome do servidor" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={confirmName !== s.name}
              loading={busy === "delete"}
              onClick={async () => {
                const ok = await run("delete", async () => await supabase.from("servers").delete().eq("id", s.id), "Servidor excluído.");
                if (ok) router.push("/home");
              }}
            >
              Excluir para sempre
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${checked ? "bg-accent" : "bg-surface-3"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}
