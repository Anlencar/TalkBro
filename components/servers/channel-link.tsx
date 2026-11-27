"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Hash, Lock, Video, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Channel } from "@/types/models";

export const CHANNEL_ICONS = { text: Hash, voice: Volume2, video: Video } as const;

export function ChannelLink({ serverId, channel }: { serverId: string; channel: Channel }) {
  const href = `/servers/${serverId}/channels/${channel.id}`;
  const active = usePathname() === href;
  const Icon = CHANNEL_ICONS[channel.type];

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-2 rounded-lg px-2 py-1.5 text-[15px] transition",
        active ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
      )}
    >
      <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-accent" : "text-faint")} aria-hidden />
      <span className="truncate">{channel.name}</span>
      {channel.is_private && <Lock className="ml-auto h-3.5 w-3.5 text-faint" aria-label="Canal privado" />}
    </Link>
  );
}
