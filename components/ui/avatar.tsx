import Image from "next/image";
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
  className?: string;
}

export function Avatar({ src, alt, size = 40, presence, className }: AvatarProps) {
  const dot = Math.max(10, Math.round(size * 0.3));
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <Image
        src={src || DEFAULT_AVATAR}
        alt={alt}
        width={size}
        height={size}
        className="h-full w-full rounded-full bg-surface-2 object-cover"
        unoptimized={!!src}
      />
      {presence && (
        <span
          aria-label={presence === "offline" ? "Offline" : PRESENCE_LABEL[presence]}
          className={cn("absolute -bottom-0.5 -right-0.5 rounded-full ring-[3px] ring-surface", presenceColor[presence])}
          style={{ width: dot, height: dot }}
        />
      )}
    </span>
  );
}
