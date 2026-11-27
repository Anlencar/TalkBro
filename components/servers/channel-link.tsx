"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import { CHANNEL_ICONS } from "@/lib/channel-icons";
import { cn } from "@/lib/utils";
import type { Channel } from "@/types/models";

export function ChannelLink({ serverId, channel, unread = false }: { serverId: string; channel: Channel; unread?: boolean }) {
  const href = `/servers/${serverId}/channels/${channel.id}`;
  const active = usePathname() === href;
  const Icon = CHANNEL_ICONS[channel.type];

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[15px] transition",
        active
          ? "bg-accent/15 font-semibold text-fg"
          : unread
            ? "font-semibold text-fg hover:bg-surface-2"
            : "text-muted hover:bg-surface-2 hover:text-fg",
      )}
    >
      {unread && !active && <span className="absolute right-2.5 h-2 w-2 rounded-full bg-accent" aria-label="Mensagens não lidas" />}
      <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-accent" : "text-faint")} aria-hidden />
      <span className="truncate">{channel.name}</span>
      {channel.is_private && <Lock className="ml-auto h-3.5 w-3.5 text-faint" aria-label="Canal privado" />}
    </Link>
  );
}
