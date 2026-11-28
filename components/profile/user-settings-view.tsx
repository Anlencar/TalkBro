"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Bell, Check, Crown, Loader2, LogOut, Palette, Shield, Sparkles, User, Wallet, X } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { useTheme } from "@/components/providers/theme-provider";
import { ImagePicker } from "@/components/server-settings/image-picker";
import { Toggle } from "@/components/server-settings/overview-tab";
import { ROLE_COLORS } from "@/components/server-settings/roles-tab";
import { useAction } from "@/components/server-settings/use-action";
import { Button } from "@/components/ui/button";
import { Field, TextAreaField } from "@/components/ui/field";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { USERNAME_REGEX } from "@/lib/validation/auth";
import { cn } from "@/lib/utils";
import type { Profile } from "@/types/models";
import { ProfileCard } from "./profile-card";

export interface UserSettingsRow {
  theme: string;
  notify_direct_messages: boolean;
  notify_mentions: boolean;
  notify_friend_requests: boolean;
  notify_server_events: boolean;
  browser_notifications: boolean;
  allow_dms_from: "everyone" | "friends" | "nobody";
}

type Tab = "profile" | "privacy" | "appearance" | "account";
const TABS: { id: Tab; label: string; icon: typeof User }[] = [
  { id: "profile", label: "Meu perfil", icon: User },
  { id: "privacy", label: "Privacidade e avisos", icon: Shield },
  { id: "appearance", label: "Aparência", icon: Palette },
  { id: "account", label: "Conta", icon: Bell },
];

export function UserSettingsView({ profile, settings, email }: { profile: Profile; settings: UserSettingsRow | null; email: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = (TABS.find((t) => t.id === params.get("tab"))?.id ?? "profile") as Tab;

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <nav aria-label="Configurações" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-3 md:w-60 md:flex-col md:border-b-0 md:border-r md:p-4">
        <p className="hidden px-3 pb-2 text-[11px] font-bold uppercase tracking-wide text-faint md:block">Configurações</p>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => router.replace(`${pathname}?tab=${t.id}`, { scroll: false })}
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition",
              tab === t.id ? "bg-accent text-white shadow-glow" : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
        <p className="hidden px-3 pb-2 pt-4 text-[11px] font-bold uppercase tracking-wide text-faint md:block">BroCoins</p>
        {[
          { href: "/shop?tab=wallet", label: "Carteira", icon: Wallet },
          { href: "/shop", label: "Loja", icon: Sparkles },
          { href: "/shop?tab=premium", label: "Imperador", icon: Crown },
        ].map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <l.icon className="h-4 w-4" /> {l.label}
          </Link>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-4 py-6 md:px-8">
          <h1 className="mb-6 font-display text-2xl font-extrabold">{TABS.find((t) => t.id === tab)!.label}</h1>
          {tab === "profile" && <ProfileTab profile={profile} />}
          {tab === "privacy" && <PrivacyTab userId={profile.id} settings={settings} />}
          {tab === "appearance" && <AppearanceTab />}
          {tab === "account" && <AccountTab email={email} />}
        </div>
      </div>
    </div>
  );
}

function ProfileTab({ profile }: { profile: Profile }) {
  const supabase = getSupabaseBrowserClient();
  const { run, busy } = useAction();
  const [f, setF] = useState({
    display_name: profile.display_name ?? "",
    username: profile.username,
    pronouns: profile.pronouns ?? "",
    bio: profile.bio ?? "",
    custom_status: profile.custom_status ?? "",
    accent_color: profile.accent_color ?? "#8b5cf6",
    avatar_url: profile.avatar_url,
    banner_url: profile.banner_url,
  });
  const [userState, setUserState] = useState<"idle" | "checking" | "ok" | "taken" | "invalid">("idle");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((prev) => ({ ...prev, [k]: v }));

  useEffect(() => {
    const u = f.username.trim();
    if (u.toLowerCase() === profile.username.toLowerCase()) return setUserState("idle");
    if (!USERNAME_REGEX.test(u)) return setUserState("invalid");
    setUserState("checking");
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc("is_username_available", { p_username: u });
      setUserState(data ? "ok" : "taken");
    }, 400);
    return () => clearTimeout(t);
  }, [f.username, profile.username, supabase]);

  const dirty =
    f.display_name !== (profile.display_name ?? "") ||
    f.username !== profile.username ||
    f.pronouns !== (profile.pronouns ?? "") ||
    f.bio !== (profile.bio ?? "") ||
    f.custom_status !== (profile.custom_status ?? "") ||
    f.accent_color !== (profile.accent_color ?? "#8b5cf6") ||
    f.avatar_url !== profile.avatar_url ||
    f.banner_url !== profile.banner_url;

  const save = () =>
    run(
      "save",
      async () => {
        if (userState === "taken" || userState === "invalid") throw new Error("Escolha outro nome de usuário.");
        return await supabase
          .from("profiles")
          .update({
            display_name: f.display_name.trim() || null,
            username: f.username.trim(),
            pronouns: f.pronouns.trim() || null,
            bio: f.bio.trim() || null,
            custom_status: f.custom_status.trim() || null,
            accent_color: f.accent_color,
            avatar_url: f.avatar_url,
            banner_url: f.banner_url,
          })
          .eq("id", profile.id);
      },
      "Perfil atualizado!",
    );

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
      <div className="space-y-6">
        <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
          <ImagePicker
            label="Foto"
            hint="GIF animado vale! Até 5 MB."
            value={f.avatar_url}
            bucket="avatars"
            folder={profile.id}
            shape="circle"
            onChange={(v) => set("avatar_url", v)}
          />
          <ImagePicker
            label="Banner"
            hint="Proporção 3:1. GIF animado vale! Até 10 MB."
            value={f.banner_url}
            bucket="banners"
            folder={profile.id}
            shape="banner"
            onChange={(v) => set("banner_url", v)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome de exibição" value={f.display_name} onChange={(e) => set("display_name", e.target.value)} maxLength={48} />
          <div className="relative">
            <Field
              label="Nome de usuário"
              value={f.username}
              onChange={(e) => set("username", e.target.value)}
              maxLength={32}
              error={userState === "taken" ? "Já está em uso." : userState === "invalid" ? "3–32 letras, números, ponto ou _." : undefined}
            />
            <span className="absolute right-3 top-[34px]">
              {userState === "checking" && <Loader2 className="h-4 w-4 animate-spin text-faint" />}
              {userState === "ok" && <Check className="h-4 w-4 text-success" />}
              {(userState === "taken" || userState === "invalid") && <X className="h-4 w-4 text-danger" />}
            </span>
          </div>
          <Field label="Pronomes" value={f.pronouns} onChange={(e) => set("pronouns", e.target.value)} maxLength={40} placeholder="ele/dele" />
          <Field label="Status personalizado" value={f.custom_status} onChange={(e) => set("custom_status", e.target.value)} maxLength={128} placeholder="Jogando o dia todo 🎮" />
        </div>
        <TextAreaField label="Sobre mim" value={f.bio} onChange={(e) => set("bio", e.target.value)} maxLength={190} hint={`${f.bio.length}/190`} />
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Cor do perfil</p>
          <div className="flex flex-wrap items-center gap-2">
            {ROLE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set("accent_color", c)}
                className={cn("h-8 w-8 rounded-full ring-offset-2 ring-offset-bg", f.accent_color === c && "ring-2 ring-fg")}
                style={{ background: c }}
                aria-label={`Cor ${c}`}
              />
            ))}
            <label className="flex h-8 items-center gap-2 rounded-full border border-line px-2 text-xs text-muted">
              <input type="color" value={f.accent_color} onChange={(e) => set("accent_color", e.target.value)} className="h-5 w-5 cursor-pointer bg-transparent" />
              Personalizada
            </label>
          </div>
        </div>
      </div>

      <div className="lg:sticky lg:top-0 lg:self-start">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Prévia</p>
        <ProfileCard
          p={{
            name: f.display_name || f.username,
            username: f.username,
            avatarUrl: f.avatar_url,
            bannerUrl: f.banner_url,
            accentColor: f.accent_color,
            bio: f.bio,
            pronouns: f.pronouns,
            customStatus: f.custom_status,
            presence: profile.presence === "invisible" ? "offline" : profile.presence,
            decoration: profile.avatar_decoration,
            effect: profile.profile_effect,
            nameStyle: profile.name_style,
            premiumUntil: profile.premium_until,
            decorationMeta: profile.decoration_meta,
            effectMeta: profile.effect_meta,
          }}
        />
        <Link href="/shop" className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <Sparkles className="h-3.5 w-3.5" /> Decorações e efeitos na Loja
        </Link>
      </div>

      {dirty && (
        <div className="sticky bottom-4 z-10 flex justify-end animate-slide-up lg:col-span-2">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-2xl">
            <span className="text-sm text-muted">Alterações não salvas</span>
            <Button size="sm" onClick={() => void save()} loading={busy === "save"}>
              Salvar perfil
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PrivacyTab({ userId, settings }: { userId: string; settings: UserSettingsRow | null }) {
  const supabase = getSupabaseBrowserClient();
  const { run } = useAction();
  if (!settings) return <p className="text-sm text-muted">Preferências indisponíveis.</p>;

  const update = (patch: Partial<UserSettingsRow>) =>
    void run("pref", async () => await supabase.from("user_settings").update(patch).eq("user_id", userId), "Preferência salva.");

  const rows: { key: keyof UserSettingsRow; label: string; desc: string }[] = [
    { key: "notify_direct_messages", label: "Mensagens diretas", desc: "Avisar quando alguém te mandar mensagem privada." },
    { key: "notify_mentions", label: "Menções", desc: "Avisar quando te mencionarem com @." },
    { key: "notify_friend_requests", label: "Amizades", desc: "Avisar sobre pedidos de amizade." },
    { key: "notify_server_events", label: "Servidores", desc: "Convites e ações de moderação." },
  ];

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Quem pode te mandar mensagem direta</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ["everyone", "Todo mundo"],
              ["friends", "Só amigos"],
              ["nobody", "Ninguém"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => update({ allow_dms_from: v })}
              className={cn(
                "rounded-2xl border px-4 py-3 text-sm font-medium transition",
                settings.allow_dms_from === v ? "border-accent bg-accent/10" : "border-line text-muted hover:border-faint",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-faint">Conversas que já existem continuam abertas.</p>
      </section>
      <section>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Avisos</p>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-4 px-4 py-3">
              <div className="flex-1">
                <p className="text-sm font-medium">{r.label}</p>
                <p className="text-xs text-muted">{r.desc}</p>
              </div>
              <Toggle checked={!!settings[r.key]} label={r.label} onChange={(v) => update({ [r.key]: v } as Partial<UserSettingsRow>)} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(
        [
          ["dark", "Escuro", "Noite roxa, confortável para os olhos."],
          ["light", "Claro", "Lavanda clarinho para o dia."],
        ] as const
      ).map(([v, label, desc]) => (
        <button
          key={v}
          type="button"
          onClick={() => setTheme(v)}
          className={cn("overflow-hidden rounded-3xl border text-left transition", theme === v ? "border-accent shadow-glow" : "border-line")}
        >
          <div className={cn("flex h-28 gap-2 p-3", v === "dark" ? "bg-[#0d0b16]" : "bg-[#f3f0fb]")}>
            <div className={cn("w-8 rounded-xl", v === "dark" ? "bg-[#1a1626]" : "bg-white")} />
            <div className={cn("flex-1 space-y-2 rounded-xl p-2", v === "dark" ? "bg-[#1a1626]" : "bg-white")}>
              <div className="h-3 w-2/3 rounded-full bg-[#8b5cf6]" />
              <div className={cn("h-3 w-1/2 rounded-full", v === "dark" ? "bg-[#2c2640]" : "bg-[#e4def3]")} />
            </div>
          </div>
          <div className="p-4">
            <p className="font-semibold">{label}</p>
            <p className="text-xs text-muted">{desc}</p>
          </div>
        </button>
      ))}
    </div>
  );
}

function AccountTab({ email }: { email: string }) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState(false);
  const supabase = getSupabaseBrowserClient();
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">E-mail</p>
        <p className="mt-1">{email}</p>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="font-semibold">Senha</p>
        <p className="text-sm text-muted">Enviamos um link seguro para o seu e-mail para você criar uma nova senha.</p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          loading={pending}
          disabled={sent}
          onClick={() =>
            start(async () => {
              await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
              });
              setSent(true);
            })
          }
        >
          {sent ? "Link enviado!" : "Trocar senha"}
        </Button>
      </div>
      <form action={signOutAction}>
        <Button variant="danger" type="submit">
          <LogOut className="h-4 w-4" /> Sair da conta
        </Button>
      </form>
    </div>
  );
}
