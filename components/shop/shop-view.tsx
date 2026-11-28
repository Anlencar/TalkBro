"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Brush, Check, Crown, History, Loader2, Lock, Rocket, Sparkles, Wallet, X } from "lucide-react";
import { ProfileCard } from "@/components/profile/profile-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import {
  COIN_NAME,
  COIN_PACKAGES,
  effectClass,
  formatBRL,
  formatCoins,
  isPremiumActive,
  nameClass,
  PREMIUM_NAME,
  PREMIUM_PERKS,
  PREMIUM_PLANS,
  TB_COIN_ICON,
  TB_GIFT_ICON,
  frameSrc,
  isCreatorFrame,
} from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { CoinTx, MyBoost, MyFrame, ShopItem } from "@/services/shop-queries";
import { CreatorEffect } from "@/components/ui/creator-media";
import { sanitizeMeta } from "@/lib/creator-anim";
import { CreatorTab } from "./creator-tab";
import type { Profile } from "@/types/models";

type Tab = "store" | "premium" | "wallet" | "create";

interface Props {
  initialTab: Tab;
  paymentStatus: string | null;
  paymentsEnabled: boolean;
  profile: Profile;
  balance: number;
  items: ShopItem[];
  owned: string[];
  transactions: CoinTx[];
  boosts: MyBoost[];
  isCreator: boolean;
  myFrames: MyFrame[];
  /** Conta administradora: pega tudo de graça */
  isAdmin: boolean;
}

export function Coin({ size = 18, className }: { size?: number; className?: string }) {
  return <Image src={TB_COIN_ICON} alt={COIN_NAME} width={size} height={size} className={cn("inline-block shrink-0", className)} />;
}

const SECTIONS: { kind: ShopItem["kind"]; title: string; hint: string }[] = [
  { kind: "decoration", title: "Decorações de foto", hint: "Um enfeite animado em volta da sua foto, em todo lugar." },
  { kind: "effect", title: "Efeitos de perfil", hint: "Animação no seu cartão de perfil quando alguém clica em você." },
  { kind: "name_style", title: "Estilos de nome", hint: "Nome colorido no perfil e na lista de membros." },
];

export function ShopView(props: Props) {
  const router = useRouter();
  const toast = useToast();
  const supabase = getSupabaseBrowserClient();
  const [tab, setTab] = useState<Tab>(props.initialTab);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<ShopItem | null>(null);
  const p = props.profile;
  const premium = isPremiumActive(p.premium_until);

  const equipped = {
    decoration: p.avatar_decoration ?? null,
    effect: p.profile_effect ?? null,
    name_style: p.name_style ?? null,
  };

  const run = async (key: string, fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
    setBusy(key);
    const { error } = await fn();
    setBusy(null);
    if (error) {
      toast.error("Não deu certo", friendlyError(error as { message?: string; code?: string }));
      return false;
    }
    toast.success(ok);
    router.refresh();
    return true;
  };

  const buy = (it: ShopItem) =>
    run(`buy:${it.id}`, () => supabase.rpc("purchase_item", { p_item: it.id }), `${it.name} é seu!`);
  const equip = (it: ShopItem, on: boolean) =>
    run(
      `equip:${it.id}`,
      () => supabase.rpc("equip_item", { p_kind: it.kind, p_item: on ? it.id : null }),
      on ? `${it.name} equipado!` : "Item removido do perfil.",
    );

  // Prévia ao vivo: o que está equipado + o item que a pessoa está olhando
  const previewSlots = { ...equipped };
  if (preview) previewSlots[preview.kind] = preview.id;
  const previewPremium = preview?.premium_only && !premium ? new Date(Date.now() + 86400000).toISOString() : p.premium_until;

  const tabs: { id: Tab; label: string; icon: typeof Sparkles }[] = [
    { id: "store", label: "Loja", icon: Sparkles },
    { id: "premium", label: "Imperador", icon: Crown },
    { id: "wallet", label: "Carteira", icon: Wallet },
    { id: "create", label: "Criar", icon: Brush },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 md:p-6">
      {/* Saldo */}
      <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-gradient-to-r from-accent/25 via-surface to-surface p-4">
        <Image src={TB_COIN_ICON} alt="" width={56} height={56} className="drop-shadow-[0_6px_18px_rgba(139,92,246,0.45)]" />
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-faint">Seu saldo</p>
          <p className="font-display text-3xl font-extrabold leading-none">
            {formatCoins(props.balance)} <span className="text-base font-bold text-muted">{COIN_NAME}</span>
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5" role="tablist">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition",
                tab === id ? "bg-accent text-white shadow-glow" : "bg-surface-2 text-muted hover:text-fg",
              )}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "store" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <div className="space-y-8">
            {SECTIONS.map((sec) => (
              <section key={sec.kind}>
                <h2 className="font-display text-lg font-extrabold">{sec.title}</h2>
                <p className="mb-3 text-sm text-muted">{sec.hint}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {props.items
                    .filter((i) => i.kind === sec.kind)
                    .map((it) => {
                      const isOwned =
                        props.owned.includes(it.id) || (it.premium_only && premium) || it.creator_id === p.id;
                      const isOn = equipped[it.kind] === it.id;
                      return (
                        <div
                          key={it.id}
                          onMouseEnter={() => setPreview(it)}
                          onFocus={() => setPreview(it)}
                          className={cn(
                            "group flex flex-col rounded-3xl border bg-surface p-3 transition hover:-translate-y-0.5 hover:shadow-xl",
                            isOn ? "border-accent" : "border-line",
                          )}
                        >
                          <ItemPreview item={it} profile={p} />
                          <div className="mt-3 flex items-center gap-1.5">
                            <p className="truncate font-semibold">{it.name}</p>
                            {it.premium_only && <Crown className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Exclusivo do Imperador" />}
                          </div>
                          <p className="line-clamp-2 min-h-8 text-xs text-muted">
                            {it.creator ? (
                              <span className="font-semibold text-accent">por @{it.creator.username} · </span>
                            ) : null}
                            {it.description}
                          </p>
                          <div className="mt-3">
                            {isOwned ? (
                              <Button
                                size="sm"
                                variant={isOn ? "secondary" : "primary"}
                                className="w-full"
                                loading={busy === `equip:${it.id}`}
                                onClick={() => void equip(it, !isOn)}
                              >
                                {isOn ? (
                                  <>
                                    <X className="h-4 w-4" /> Remover
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-4 w-4" /> Usar
                                  </>
                                )}
                              </Button>
                            ) : it.premium_only ? (
                              <Button size="sm" variant="secondary" className="w-full" onClick={() => setTab("premium")}>
                                <Lock className="h-4 w-4" /> Imperador
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                className="w-full"
                                loading={busy === `buy:${it.id}`}
                                disabled={!props.isAdmin && props.balance < it.price}
                                onClick={() => void buy(it)}
                                title={!props.isAdmin && props.balance < it.price ? "Saldo insuficiente" : undefined}
                              >
                                {props.isAdmin ? (
                                  "Pegar de graça"
                                ) : (
                                  <>
                                    <Coin size={16} /> {formatCoins(it.price)}
                                  </>
                                )}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            ))}
          </div>

          <aside className="lg:sticky lg:top-4 lg:self-start">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-faint">
              {preview ? `Prévia: ${preview.name}` : "Seu perfil"}
            </p>
            <ProfileCard
              p={{
                name: p.display_name || p.username,
                username: p.username,
                avatarUrl: p.avatar_url,
                bannerUrl: p.banner_url,
                accentColor: p.accent_color,
                bio: p.bio,
                pronouns: p.pronouns,
                customStatus: p.custom_status,
                presence: p.presence === "invisible" ? "offline" : p.presence,
                decoration: previewSlots.decoration,
                effect: previewSlots.effect,
                nameStyle: previewSlots.name_style,
                premiumUntil: previewPremium,
                decorationMeta:
                  preview?.kind === "decoration" ? itemMeta(preview) : p.decoration_meta,
                effectMeta: preview?.kind === "effect" ? itemMeta(preview) : p.effect_meta,
              }}
            />
            <p className="mt-2 text-xs text-faint">Passe o mouse num item para ver como fica em você.</p>
          </aside>
        </div>
      )}

      {tab === "premium" && <PremiumTab {...props} premium={premium} busy={busy} run={run} />}
      {tab === "wallet" && <WalletTab {...props} />}
      {tab === "create" && (
        <CreatorTab
          isCreator={props.isCreator}
          frames={props.myFrames}
          profile={p}
          onSubscribe={() => setTab("premium")}
        />
      )}
    </div>
  );
}

const itemMeta = (it: ShopItem) => ({ media: it.media_type ?? "image", anim: it.anim ?? {} });

function ItemPreview({ item, profile }: { item: ShopItem; profile: Profile }) {
  if (item.kind === "decoration")
    return (
      <div className="flex h-28 items-center justify-center rounded-2xl bg-surface-2">
        <Avatar src={profile.avatar_url} alt="" size={64} decoration={item.id} decorationMeta={itemMeta(item)} />
      </div>
    );
  if (item.kind === "effect")
    return (
      <div className="relative h-28 overflow-hidden rounded-2xl bg-gradient-to-br from-surface-3 to-surface-2">
        {isCreatorFrame(item.id) ? (
          <CreatorEffect src={frameSrc(item.id)} {...sanitizeMeta(itemMeta(item))} />
        ) : (
          <span aria-hidden className={effectClass(item.id)} />
        )}
        <div className="absolute bottom-2 left-2">
          <Avatar src={profile.avatar_url} alt="" size={36} />
        </div>
      </div>
    );
  return (
    <div className="flex h-28 items-center justify-center rounded-2xl bg-surface-2 px-2">
      <span className={cn("truncate font-display text-xl font-extrabold", nameClass(item.id))}>
        {profile.display_name || profile.username}
      </span>
    </div>
  );
}

function PremiumTab(
  props: Props & {
    premium: boolean;
    busy: string | null;
    run: (key: string, fn: () => PromiseLike<{ error: unknown }>, ok: string) => Promise<boolean>;
  },
) {
  const supabase = getSupabaseBrowserClient();
  const until = props.profile.premium_until ? new Date(props.profile.premium_until) : null;
  const premiumBoosts = props.boosts.filter((b) => b.source === "premium");

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-warning/30 bg-gradient-to-br from-[#2a1a4a] via-surface to-[#3b2408] p-6 md:p-8">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_220px]">
          <div>
            <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-warning">
              <Crown className="h-4 w-4" /> {PREMIUM_NAME}
            </p>
            <h2 className="mt-2 font-display text-3xl font-extrabold leading-tight md:text-4xl">Vire o rei da Antártida.</h2>
            <p className="mt-2 max-w-md text-muted">
              Personalize ainda mais o seu perfil e dê força para os servidores que você curte.
            </p>
            {props.premium && until && (
              <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-success/15 px-3 py-1.5 text-sm font-semibold text-success">
                <Check className="h-4 w-4" /> Ativo até {until.toLocaleDateString("pt-BR")}
              </p>
            )}
          </div>
          <Image src={TB_GIFT_ICON} alt="" width={220} height={220} className="mx-auto drop-shadow-[0_12px_30px_rgba(168,85,247,0.45)]" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {PREMIUM_PERKS.map((perk) => (
          <div key={perk.title} className="rounded-3xl border border-line bg-surface p-4">
            <p className="font-semibold">{perk.title}</p>
            <p className="text-sm text-muted">{perk.text}</p>
          </div>
        ))}
      </div>

      <div>
        <h3 className="mb-3 font-display text-lg font-extrabold">{props.premium ? "Renovar ou estender" : "Assinar"}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {PREMIUM_PLANS.map((plan) => (
            <div key={plan.id} className="flex flex-col rounded-3xl border border-line bg-surface p-4">
              <p className="font-display text-xl font-extrabold">{plan.label}</p>
              {"note" in plan && <p className="text-xs font-semibold text-success">{plan.note}</p>}
              <p className="mt-2 flex items-center gap-1.5 text-lg font-bold">
                <Coin size={20} /> {formatCoins(plan.price)}
              </p>
              <Button
                className="mt-3"
                loading={props.busy === `premium:${plan.id}`}
                disabled={props.balance < plan.price}
                onClick={() =>
                  void props.run(`premium:${plan.id}`, () => supabase.rpc("buy_premium", { p_plan: plan.id }), "Bem-vindo ao Imperador! 👑")
                }
              >
                <Crown className="h-4 w-4" /> {props.premium ? "Estender" : "Assinar"}
              </Button>
              {props.balance < plan.price && (
                <Link href="/shop?tab=wallet" className="mt-2 text-center text-xs text-accent hover:underline">
                  Faltam {formatCoins(plan.price - props.balance)} {COIN_NAME}
                </Link>
              )}
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-faint">Pago com {COIN_NAME}. Não renova sozinho: você escolhe quando estender.</p>
      </div>

      {props.premium && (
        <div className="rounded-3xl border border-line bg-surface p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <Rocket className="h-4 w-4 text-accent" /> Seus impulsos do Imperador ({premiumBoosts.length}/2)
          </h3>
          <p className="text-sm text-muted">Use em qualquer servidor em Configurações do servidor → Impulsos.</p>
          {premiumBoosts.length > 0 && (
            <ul className="mt-3 space-y-2">
              {premiumBoosts.map((b) => (
                <li key={b.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2">
                  <span className="truncate font-medium">{b.server?.name ?? "Servidor"}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    loading={props.busy === `unboost:${b.id}`}
                    onClick={() =>
                      void props.run(`unboost:${b.id}`, () => supabase.rpc("remove_premium_boost", { p_boost: b.id }), "Impulso liberado.")
                    }
                  >
                    Retirar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function WalletTab(props: Props) {
  const toast = useToast();
  const [loading, setLoading] = useState<string | null>(null);

  const checkout = async (packageId: string) => {
    setLoading(packageId);
    try {
      const res = await fetch("/api/coins/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Não foi possível iniciar o pagamento.");
      window.location.href = data.url;
    } catch (e) {
      setLoading(null);
      toast.error("Pagamento", e instanceof Error ? e.message : "Tente novamente.");
    }
  };

  const status = props.paymentStatus;
  return (
    <div className="space-y-6">
      {status && (
        <div
          role="status"
          className={cn(
            "rounded-2xl px-4 py-3 text-sm font-medium",
            status === "sucesso" ? "bg-success/15 text-success" : status === "pendente" ? "bg-warning/15 text-warning" : "bg-danger/15 text-danger",
          )}
        >
          {status === "sucesso"
            ? "Pagamento aprovado! Suas moedas já estão na carteira."
            : status === "pendente"
              ? "Pagamento em análise. Assim que o Mercado Pago confirmar (no Pix, em segundos), as moedas caem sozinhas."
              : "O pagamento não foi concluído. Nenhum valor foi cobrado."}
        </div>
      )}

      <section>
        <h2 className="font-display text-lg font-extrabold">Comprar {COIN_NAME}</h2>
        <p className="mb-3 text-sm text-muted">Pix, cartão ou boleto pelo Mercado Pago. As moedas entram automaticamente após a confirmação.</p>
        {!props.paymentsEnabled && (
          <p className="mb-3 rounded-2xl bg-warning/15 px-4 py-3 text-sm text-warning">
            As compras com dinheiro estão temporariamente indisponíveis. Tente novamente mais tarde.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {COIN_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={cn(
                "relative flex flex-col items-center rounded-3xl border bg-surface p-4 text-center",
                pkg.highlight ? "border-accent shadow-glow" : "border-line",
              )}
            >
              {pkg.highlight && (
                <span className="absolute -top-2.5 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white">Mais vendido</span>
              )}
              <Image src={TB_COIN_ICON} alt="" width={64} height={64} />
              <p className="mt-2 font-display text-2xl font-extrabold">{formatCoins(pkg.coins)}</p>
              {pkg.bonus > 0 ? (
                <p className="text-xs font-semibold text-success">+{formatCoins(pkg.bonus)} de bônus</p>
              ) : (
                <p className="text-xs text-faint">{COIN_NAME}</p>
              )}
              <Button
                className="mt-3 w-full"
                disabled={!props.paymentsEnabled || (!!loading && loading !== pkg.id)}
                loading={loading === pkg.id}
                onClick={() => void checkout(pkg.id)}
              >
                {formatBRL(pkg.priceCents)}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <h3 className="mb-3 flex items-center gap-2 font-semibold">
          <History className="h-4 w-4 text-accent" /> Extrato
        </h3>
        {props.transactions.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma movimentação ainda.</p>
        ) : (
          <ul className="divide-y divide-line">
            {props.transactions.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.description}</p>
                  <p className="text-xs text-faint">{new Date(t.created_at).toLocaleString("pt-BR")}</p>
                </div>
                <span className={cn("flex items-center gap-1 font-bold", t.amount > 0 ? "text-success" : "text-fg")}>
                  {t.amount > 0 ? "+" : ""}
                  {formatCoins(t.amount)} <Coin size={14} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {loading && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Abrindo o Mercado Pago…
        </p>
      )}
    </div>
  );
}
