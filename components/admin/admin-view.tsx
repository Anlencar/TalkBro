"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreatorEffect, CreatorFrame } from "@/components/ui/creator-media";
import { sanitizeMeta } from "@/lib/creator-anim";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import { COIN_NAME, formatBRL, formatCoins, frameSrc } from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface AdminStats {
  users?: number;
  servers?: number;
  paid_orders?: number;
  revenue_cents?: number;
  coins_sold?: number;
  fees_earned?: number;
  premium_users?: number;
  frames?: number;
}

export interface PendingFrame {
  id: string;
  kind: "decoration" | "effect";
  media_type: "image" | "video";
  anim: Record<string, unknown> | null;
  name: string;
  description: string;
  price: number;
  created_at: string;
  creator_id: string;
  creator_username: string;
  creator_name: string | null;
}

export function AdminView({ stats, pending }: { stats: AdminStats; pending: PendingFrame[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const review = async (f: PendingFrame, approve: boolean) => {
    setBusy(f.id);
    const { error } = await getSupabaseBrowserClient().rpc("review_frame", {
      p_item: f.id,
      p_approve: approve,
      p_reason: approve ? null : reasons[f.id]?.trim() || "Não segue as regras da loja.",
    });
    setBusy(null);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else {
      toast.success(approve ? `"${f.name}" está na loja!` : `"${f.name}" foi recusada.`);
      router.refresh();
    }
  };

  const cards = [
    { label: "Usuários", value: formatCoins(stats.users ?? 0) },
    { label: "Servidores", value: formatCoins(stats.servers ?? 0) },
    { label: "Faturamento (pago)", value: formatBRL(stats.revenue_cents ?? 0) },
    { label: "Compras aprovadas", value: formatCoins(stats.paid_orders ?? 0) },
    { label: `${COIN_NAME} vendidas`, value: formatCoins(stats.coins_sold ?? 0) },
    { label: "Comissões recebidas", value: `${formatCoins(stats.fees_earned ?? 0)} ${COIN_NAME}` },
    { label: "Assinantes Imperador", value: formatCoins(stats.premium_users ?? 0) },
    { label: "Molduras na loja", value: formatCoins(stats.frames ?? 0) },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-3xl border border-line bg-surface p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-faint">{c.label}</p>
            <p className="mt-1 font-display text-2xl font-extrabold">{c.value}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="font-display text-lg font-extrabold">Criações para analisar ({pending.length})</h2>
        <p className="mb-3 text-sm text-muted">Confira se a imagem é original e apropriada antes de liberar na loja.</p>
        {pending.length === 0 ? (
          <p className="rounded-3xl border border-line bg-surface p-4 text-sm text-muted">Nada para analisar agora. 🐧</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {pending.map((f) => (
              <li key={f.id} className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4">
                <div className="flex gap-4">
                  <span className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[conic-gradient(#2a2440_25%,#1c1830_0_50%,#2a2440_0_75%,#1c1830_0)] bg-[length:16px_16px]">
                    {f.kind === "effect" ? (
                      <CreatorEffect src={frameSrc(f.id)} {...sanitizeMeta({ media: f.media_type, anim: f.anim })} />
                    ) : (
                      <span className="relative h-14 w-14 rounded-full bg-accent/40">
                        <CreatorFrame src={frameSrc(f.id)} {...sanitizeMeta({ media: f.media_type, anim: f.anim })} />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{f.name}</p>
                    <p className="text-xs text-muted">
                      {f.kind === "effect" ? "Efeito" : "Moldura"}
                      {f.media_type === "video" ? " (vídeo)" : ""} · por @{f.creator_username} · {formatCoins(f.price)} {COIN_NAME}
                    </p>
                    {f.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{f.description}</p>}
                    <a href={frameSrc(f.id)} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-accent hover:underline">
                      Abrir imagem
                    </a>
                  </div>
                </div>
                <input
                  value={reasons[f.id] ?? ""}
                  onChange={(e) => setReasons((r) => ({ ...r, [f.id]: e.target.value }))}
                  maxLength={200}
                  placeholder="Motivo, se for recusar (opcional)"
                  className="h-10 rounded-xl border border-line bg-surface-2 px-3 text-sm outline-none focus:border-accent"
                />
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" className="flex-1" onClick={() => void review(f, false)} disabled={busy === f.id}>
                    <X className="h-4 w-4" /> Recusar
                  </Button>
                  <Button size="sm" className="flex-1" onClick={() => void review(f, true)} loading={busy === f.id}>
                    <Check className="h-4 w-4" /> Aprovar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
