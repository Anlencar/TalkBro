import { Crown } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { CreatorEffect } from "@/components/ui/creator-media";
import { sanitizeMeta } from "@/lib/creator-anim";
import { effectClass, frameSrc, isCreatorFrame, isPremiumActive, nameClass, visibleItem } from "@/lib/shop";
import { cn } from "@/lib/utils";
import type { PresenceStatus } from "@/types/models";

export interface ProfileCardData {
  name: string;
  username: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  accentColor: string | null;
  bio: string | null;
  pronouns?: string | null;
  customStatus: string | null;
  presence?: PresenceStatus | "offline";
  decoration?: string | null;
  effect?: string | null;
  nameStyle?: string | null;
  premiumUntil?: string | null;
  decorationMeta?: unknown;
  effectMeta?: unknown;
  /** Prévia no estúdio (arquivos locais) */
  decorationSrc?: string | null;
  effectSrc?: string | null;
  layerSrcs?: (string | null)[];
}

/** Selo "BOT" ao lado do nome. */
export function BotBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-bold leading-none text-white", className)}>
      BOT
    </span>
  );
}

/** Cartão de perfil (prévia das configurações, clique em membros, amigos). */
export function ProfileCard({ p, className, children }: { p: ProfileCardData; className?: string; children?: React.ReactNode }) {
  const accent = p.accentColor ?? "#8b5cf6";
  const deco = visibleItem(p.decoration, p.premiumUntil);
  const fx = visibleItem(p.effect, p.premiumUntil);
  const nameStyle = visibleItem(p.nameStyle, p.premiumUntil);
  const premium = isPremiumActive(p.premiumUntil);

  return (
    <div className={cn("relative isolate overflow-hidden rounded-3xl border border-line bg-surface", className)}>
      <div className="relative h-24" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}33)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- banner pode ser GIF animado */}
        {p.bannerUrl && <img src={p.bannerUrl} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="relative px-4 pb-4">
        <div className="-mt-10 inline-block rounded-full p-1" style={{ background: "var(--tb-surface)" }}>
          <Avatar src={p.avatarUrl} alt="" size={72} presence={p.presence} decoration={deco} decorationMeta={p.decorationMeta} decorationSrc={p.decorationSrc} decorationLayerSrcs={p.decorationSrc ? p.layerSrcs : undefined} />
        </div>
        <p className="mt-1 flex items-center gap-1.5 font-display text-xl font-extrabold leading-tight">
          <span className={cn("truncate", nameClass(nameStyle))}>{p.name}</span>
          {premium && (
            <span
              title="TalkBro Imperador"
              className="inline-flex shrink-0 items-center rounded-full bg-gradient-to-r from-amber-300 to-amber-500 p-1 text-amber-950"
            >
              <Crown className="h-3 w-3" aria-label="TalkBro Imperador" />
            </span>
          )}
        </p>
        <p className="text-sm text-muted">
          @{p.username}
          {p.pronouns ? <span className="text-faint"> · {p.pronouns}</span> : null}
        </p>
        {p.customStatus && (
          <p className="mt-2 rounded-xl px-3 py-1.5 text-sm" style={{ background: `${accent}1f` }}>
            {p.customStatus}
          </p>
        )}
        {p.bio && (
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-faint">Sobre mim</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-fg/90">{p.bio}</p>
          </div>
        )}
        {children}
      </div>
      {/* Efeito por cima de tudo (sem bloquear cliques), como um filtro animado */}
      {p.effectSrc ? (
        <CreatorEffect src={p.effectSrc} {...sanitizeMeta(p.effectMeta)} className="z-10" layerSrcs={p.layerSrcs} />
      ) : fx && isCreatorFrame(fx) ? (
        <CreatorEffect src={frameSrc(fx)} {...sanitizeMeta(p.effectMeta)} className="z-10" />
      ) : (
        fx && <span aria-hidden className={effectClass(fx)} style={{ zIndex: 10 }} />
      )}
    </div>
  );
}
