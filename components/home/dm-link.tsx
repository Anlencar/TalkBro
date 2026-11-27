"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { X } from "lucide-react";
import { closeDmAction } from "@/app/actions/dm";
import { Avatar } from "@/components/ui/avatar";
import { useToast } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";
import type { PresenceStatus } from "@/types/models";

interface Props {
  conversationId: string;
  name: string;
  avatarUrl: string | null;
  presence: PresenceStatus | "offline";
  unread: number;
}

export function DmLink({ conversationId, name, avatarUrl, presence, unread }: Props) {
  const href = `/dm/${conversationId}`;
  const pathname = usePathname();
  const active = pathname === href;
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const close = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    startTransition(async () => {
      const res = await closeDmAction(conversationId);
      if (!res.ok) {
        toast.error("Não foi possível fechar", res.error);
        return;
      }
      if (active) router.push("/home");
      router.refresh();
    });
  };

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition",
        active ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
        pending && "opacity-50",
      )}
    >
      <Avatar src={avatarUrl} alt="" size={32} presence={presence} />
      <span className={cn("min-w-0 flex-1 truncate text-sm", unread > 0 && !active && "font-semibold text-fg")}>{name}</span>
      {unread > 0 && !active && (
        <span className="rounded-full bg-danger px-1.5 text-[11px] font-bold text-white" aria-label={`${unread} não lidas`}>
          {unread > 98 ? "99+" : unread}
        </span>
      )}
      <button
        type="button"
        onClick={close}
        className="hidden rounded p-0.5 text-faint hover:text-fg group-hover:block"
        aria-label={`Fechar conversa com ${name}`}
        title="Fechar conversa"
      >
        <X className="h-4 w-4" />
      </button>
    </Link>
  );
}
