"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Brush, CheckCircle2, Clock, Crown, Trash2, XCircle } from "lucide-react";
import { StudioEditor } from "@/components/creator/studio-editor";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CreatorEffect } from "@/components/ui/creator-media";
import { useToast } from "@/components/ui/toaster";
import { sanitizeMeta } from "@/lib/creator-anim";
import { friendlyError } from "@/lib/errors";
import { COIN_NAME, CREATOR_SHARE, formatCoins, frameSrc, TB_COIN_ICON } from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { MyFrame } from "@/services/shop-queries";
import type { Profile } from "@/types/models";

const STATUS = {
  pending: { label: "Em análise", icon: Clock, cls: "bg-warning/15 text-warning" },
  approved: { label: "Na loja", icon: CheckCircle2, cls: "bg-success/15 text-success" },
  rejected: { label: "Recusada", icon: XCircle, cls: "bg-danger/15 text-danger" },
} as const;

/** Aba "Criar": estúdio + lista das criações do usuário. */
export function CreatorTab({
  isCreator,
  frames,
  profile,
  onSubscribe,
}: {
  isCreator: boolean;
  frames: MyFrame[];
  profile: Profile;
  onSubscribe: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const remove = async (f: MyFrame) => {
    const msg = f.sales > 0 ? `Tirar "${f.name}" da loja? Quem já comprou continua com ela.` : `Apagar "${f.name}"?`;
    if (!window.confirm(msg)) return;
    setBusy(f.id);
    const { error } = await getSupabaseBrowserClient().rpc("remove_frame", { p_item: f.id });
    setBusy(null);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else {
      toast.success(f.sales > 0 ? "Tirado da loja." : "Apagado.");
      router.refresh();
    }
  };

  return (
    <div className="space-y-6">
      {!isCreator && (
        <div className="rounded-3xl border border-line bg-gradient-to-br from-accent/20 via-surface to-surface p-6">
          <Brush className="h-7 w-7 text-accent" />
          <h2 className="mt-2 font-display text-xl font-extrabold">Crie molduras e efeitos e ganhe {COIN_NAME}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            Teste o estúdio abaixo à vontade. Para vender, assine o <strong className="text-fg">Imperador</strong> de 3 meses ou 1 ano: a
            cada venda, <strong className="text-fg">{Math.round(CREATOR_SHARE * 100)}%</strong> vai para você.
          </p>
          <Button className="mt-4" onClick={onSubscribe}>
            <Crown className="h-4 w-4" /> Ver planos do Imperador
          </Button>
        </div>
      )}

      <StudioEditor profile={profile} />

      <section>
        <h3 className="mb-3 font-display text-lg font-extrabold">Suas criações</h3>
        {frames.length === 0 ? (
          <p className="text-sm text-muted">Você ainda não criou nada.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {frames.map((f) => {
              const st = STATUS[f.status];
              const meta = sanitizeMeta({ media: f.media_type, anim: f.anim });
              return (
                <li key={f.id} className="flex gap-3 rounded-3xl border border-line bg-surface p-3">
                  {f.kind === "effect" ? (
                    <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-surface-2">
                      <CreatorEffect src={frameSrc(f.id)} {...meta} />
                    </span>
                  ) : (
                    <span className="m-2 inline-flex shrink-0">
                      <Avatar src={profile.avatar_url} alt="" size={48} decorationSrc={frameSrc(f.id)} decorationMeta={meta} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold">{f.name}</p>
                      <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", st.cls)}>
                        <st.icon className="h-3 w-3" /> {f.active || f.status !== "approved" ? st.label : "Fora da loja"}
                      </span>
                    </div>
                    <p className="text-xs text-faint">{f.kind === "effect" ? "Efeito de perfil" : "Moldura"}{f.media_type === "video" ? " · vídeo" : ""}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-sm">
                      <Image src={TB_COIN_ICON} alt="" width={14} height={14} /> {formatCoins(f.price)} · {f.sales}{" "}
                      {f.sales === 1 ? "venda" : "vendas"} · ganhou {formatCoins(f.earned)}
                    </p>
                    {f.status === "rejected" && f.reject_reason && <p className="mt-1 text-xs text-danger">Motivo: {f.reject_reason}</p>}
                  </div>
                  {(f.active || f.status !== "approved") && (
                    <button
                      type="button"
                      onClick={() => void remove(f)}
                      disabled={busy === f.id}
                      className="self-start rounded-lg p-2 text-faint hover:bg-danger/10 hover:text-danger"
                      aria-label={`Remover ${f.name}`}
                      title={f.sales > 0 ? "Tirar da loja" : "Apagar"}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
