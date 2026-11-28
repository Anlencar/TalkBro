"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Check, Crown, Lock, Rocket } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import {
  BOOST_LEVELS,
  BOOST_PRICE,
  boostLevel,
  COIN_NAME,
  formatCoins,
  isPremiumActive,
  PREMIUM_BOOSTS,
  TB_COIN_ICON,
} from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface BoostRow {
  id: string;
  user_id: string;
  source: "premium" | "coins" | "admin";
  expires_at: string;
  profile: { username: string; display_name: string | null; avatar_url: string | null } | null;
}

/**
 * Impulsos do servidor: barra de nível, vantagens e botão de impulsionar.
 * Carrega os próprios dados, então funciona nas configurações e no menu do servidor.
 */
export function BoostPanel({ serverId, serverName }: { serverId: string; serverName: string }) {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const toast = useToast();
  const [boosts, setBoosts] = useState<BoostRow[] | null>(null);
  const [me, setMe] = useState<{
    id: string;
    premiumUntil: string | null;
    balance: number;
    premiumUsed: number;
    isAdmin: boolean;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;
    if (!uid) return;
    const now = new Date().toISOString();
    const [b, prof, wallet, mine, admin] = await Promise.all([
      supabase
        .from("server_boosts")
        .select("id, user_id, source, expires_at, profile:profiles(username, display_name, avatar_url)")
        .eq("server_id", serverId)
        .gt("expires_at", now)
        .order("created_at"),
      supabase.from("profiles").select("premium_until").eq("id", uid).maybeSingle(),
      supabase.rpc("ensure_wallet"),
      supabase.from("server_boosts").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("source", "premium").gt("expires_at", now),
      supabase.rpc("is_platform_admin"),
    ]);
    setBoosts((b.data ?? []) as unknown as BoostRow[]);
    setMe({
      id: uid,
      premiumUntil: (prof.data as { premium_until: string | null } | null)?.premium_until ?? null,
      balance: Number(wallet.data ?? 0),
      premiumUsed: mine.count ?? 0,
      isAdmin: admin.data === true,
    });
  }, [serverId, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const boost = async (usePremium: boolean) => {
    setBusy(usePremium ? "premium" : "coins");
    const { error } = await supabase.rpc("boost_server", { p_server: serverId, p_use_premium: usePremium });
    setBusy(null);
    if (error) {
      toast.error("Não deu certo", friendlyError(error));
      return;
    }
    toast.success(`Você impulsionou ${serverName}! 🚀`);
    await load();
    router.refresh();
  };

  const count = boosts?.length ?? 0;
  const level = boostLevel(count);
  const next = BOOST_LEVELS[Math.min(3, level + 1)]!;
  const prevNeeded = BOOST_LEVELS[level]!.needed;
  const progress = level === 3 ? 100 : ((count - prevNeeded) / (next.needed - prevNeeded)) * 100;
  const premium = isPremiumActive(me?.premiumUntil);
  const premiumLeft = premium ? PREMIUM_BOOSTS - (me?.premiumUsed ?? 0) : 0;

  // Agrupa impulsionadores
  const boosters = new Map<string, { row: BoostRow; n: number }>();
  for (const b of boosts ?? []) {
    const cur = boosters.get(b.user_id);
    boosters.set(b.user_id, { row: b, n: (cur?.n ?? 0) + 1 });
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/30 via-surface to-surface p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-accent text-white shadow-glow">
            <Rocket className="h-7 w-7" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-faint">Impulsos de {serverName}</p>
            <p className="font-display text-2xl font-extrabold">
              Nível {level} · {count} {count === 1 ? "impulso" : "impulsos"}
            </p>
          </div>
        </div>

        <div className="mt-5">
          <div className="relative h-3 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-accent to-sky-400 transition-[width] duration-700"
              style={{ width: `${Math.max(3, Math.min(100, progress))}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted">
            {BOOST_LEVELS.map((l) => (
              <span key={l.level} className={cn(level >= l.level && "font-bold text-fg")}>
                Nv {l.level}
                {l.level > 0 && <span className="text-faint"> · {l.needed}</span>}
              </span>
            ))}
          </div>
          {level < 3 && (
            <p className="mt-2 text-sm text-muted">
              Faltam <strong className="text-fg">{next.needed - count}</strong> para o nível {next.level}.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {BOOST_LEVELS.slice(1).map((l) => (
          <div key={l.level} className={cn("rounded-3xl border bg-surface p-4", level >= l.level ? "border-accent" : "border-line")}>
            <p className="flex items-center gap-1.5 font-semibold">
              {level >= l.level ? <Check className="h-4 w-4 text-success" /> : <Lock className="h-4 w-4 text-faint" />}
              Nível {l.level}
              <span className="ml-auto text-xs font-normal text-faint">{l.needed} impulsos</span>
            </p>
            <ul className="mt-2 space-y-1 text-sm text-muted">
              {l.perks.map((perk) => (
                <li key={perk}>• {perk}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 rounded-3xl border border-line bg-surface p-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Impulsionar este servidor</p>
          <p className="text-sm text-muted">
            Cada impulso dura 30 dias. Seu saldo:{" "}
            <span className="inline-flex items-center gap-1 font-semibold text-fg">
              <Image src={TB_COIN_ICON} alt="" width={14} height={14} /> {formatCoins(me?.balance ?? 0)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {me?.isAdmin ? (
            <Button onClick={() => void boost(false)} loading={busy === "coins"}>
              <Rocket className="h-4 w-4" /> Impulsionar de graça (admin)
            </Button>
          ) : null}
          {!me?.isAdmin && premium && (
            <Button variant="secondary" onClick={() => void boost(true)} loading={busy === "premium"} disabled={!me || premiumLeft <= 0}>
              <Crown className="h-4 w-4 text-warning" /> Usar impulso do Imperador ({Math.max(0, premiumLeft)})
            </Button>
          )}
          {!me?.isAdmin && (
            <Button onClick={() => void boost(false)} loading={busy === "coins"} disabled={!me || (me?.balance ?? 0) < BOOST_PRICE}>
              <Rocket className="h-4 w-4" /> Impulsionar · {BOOST_PRICE} {COIN_NAME}
            </Button>
          )}
        </div>
        {me && !me.isAdmin && me.balance < BOOST_PRICE && !premiumLeft && (
          <p className="w-full text-xs text-muted">
            Sem saldo suficiente.{" "}
            <Link href="/shop?tab=wallet" className="text-accent hover:underline">
              Comprar {COIN_NAME}
            </Link>{" "}
            ou{" "}
            <Link href="/shop?tab=premium" className="text-accent hover:underline">
              assinar o Imperador
            </Link>{" "}
            (2 impulsos inclusos).
          </p>
        )}
      </div>

      {boosters.size > 0 && (
        <div className="rounded-3xl border border-line bg-surface p-4">
          <p className="mb-2 font-semibold">Quem impulsiona</p>
          <ul className="flex flex-wrap gap-2">
            {[...boosters.values()].map(({ row, n }) => (
              <li key={row.user_id} className="flex items-center gap-2 rounded-full bg-surface-2 py-1 pl-1 pr-3 text-sm">
                <Avatar src={row.profile?.avatar_url} alt="" size={24} />
                {row.profile ? row.profile.display_name || row.profile.username : "alguém"}
                {n > 1 && <span className="text-xs text-faint">×{n}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {boosts === null && <p className="text-sm text-muted">Carregando…</p>}
    </div>
  );
}
