import { Avatar } from "@/components/ui/avatar";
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
}

/** Cartão de perfil (usado na prévia das configurações e no clique em membros). */
export function ProfileCard({ p, className, children }: { p: ProfileCardData; className?: string; children?: React.ReactNode }) {
  const accent = p.accentColor ?? "#8b5cf6";
  return (
    <div className={cn("overflow-hidden rounded-3xl border border-line bg-surface", className)}>
      <div className="relative h-24" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}33)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- banner pode ser GIF animado */}
        {p.bannerUrl && <img src={p.bannerUrl} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="px-4 pb-4">
        <div className="-mt-10 inline-block rounded-full p-1" style={{ background: "var(--tb-surface)" }}>
          <Avatar src={p.avatarUrl} alt="" size={72} presence={p.presence} />
        </div>
        <p className="mt-1 font-display text-xl font-extrabold leading-tight">{p.name}</p>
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
    </div>
  );
}
