import type { CSSProperties } from "react";
import Image from "next/image";
import { decorationClass, frameSrc, isCreatorFrame } from "@/lib/shop";
import { cn } from "@/lib/utils";
import type { PresenceStatus } from "@/types/models";

const DEFAULT_AVATAR = "/images/branding/talkbro-avatar-default.png";

const presenceColor: Record<PresenceStatus | "offline", string> = {
  online: "bg-success",
  idle: "bg-warning",
  dnd: "bg-danger",
  invisible: "bg-faint",
  offline: "bg-faint",
};

export const PRESENCE_LABEL: Record<PresenceStatus, string> = {
  online: "Online",
  idle: "Ausente",
  dnd: "Não perturbe",
  invisible: "Invisível",
};

interface AvatarProps {
  src?: string | null;
  alt: string;
  size?: number;
  presence?: PresenceStatus | "offline";
  /** Anel verde de "falando agora" (salas de voz). */
  speaking?: boolean;
  /** Decoração da loja já validada (use visibleItem) */
  decoration?: string | null;
  className?: string;
}

export function Avatar({ src, alt, size = 40, presence, speaking, decoration, className }: AvatarProps) {
  const dot = Math.max(10, Math.round(size * 0.3));
  const ring = Math.max(2, Math.round(size / 22));
  return (
    <span
      className={cn("relative inline-flex shrink-0 rounded-full align-middle transition-shadow duration-150", className)}
      style={{
        width: size,
        height: size,
        boxShadow: speaking
          ? `0 0 0 ${ring}px var(--tb-surface), 0 0 0 ${ring * 2}px var(--tb-success), 0 0 ${ring * 6}px rgba(34,197,94,0.45)`
          : undefined,
      }}
    >
      <Image
        src={src || DEFAULT_AVATAR}
        alt={alt}
        width={size}
        height={size}
        className="h-full w-full rounded-full bg-surface-2 object-cover"
        unoptimized={!!src}
      />
      {isCreatorFrame(decoration) ? (
        // eslint-disable-next-line @next/next/no-img-element -- moldura enviada por criador (pode ser GIF)
        <img
          src={frameSrc(decoration)}
          alt=""
          aria-hidden
          draggable={false}
          className="pointer-events-none absolute left-1/2 top-1/2 z-[1] h-[136%] w-[136%] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain"
        />
      ) : decoration && (
        <span
          aria-hidden
          className={decorationClass(decoration)}
          style={{ "--tb-ring": `${Math.max(2, Math.round(size / 14))}px` } as CSSProperties}
        />
      )}
      {presence && (
        <span
          aria-label={presence === "offline" ? "Offline" : PRESENCE_LABEL[presence]}
          className={cn("absolute -bottom-0.5 -right-0.5 z-[2] rounded-full ring-[3px] ring-surface", presenceColor[presence])}
          style={{ width: dot, height: dot }}
        />
      )}
    </span>
  );
}
