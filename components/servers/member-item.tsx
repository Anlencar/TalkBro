"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Crown, MessageCircle } from "lucide-react";
import { openDmAction } from "@/app/actions/dm";
import { useShell } from "@/components/layout/app-shell";
import { ProfileCard } from "@/components/profile/profile-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import type { PresenceStatus } from "@/types/models";

interface Props {
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  presence: PresenceStatus | "offline";
  customStatus: string | null;
  bannerUrl: string | null;
  bio: string | null;
  accentColor: string | null;
  pronouns: string | null;
  isOwner: boolean;
}

export function MemberItem(p: Props) {
  const { profile } = useShell();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLLIElement>(null);
  const router = useRouter();
  const toast = useToast();
  const isMe = profile.id === p.userId;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const message = () =>
    startTransition(async () => {
      const res = await openDmAction(p.userId);
      if (!res.ok) {
        toast.error("Não foi possível abrir a conversa", res.error);
        return;
      }
      setOpen(false);
      router.push(`/dm/${res.data.conversationId}`);
    });

  return (
    <li ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-surface-2"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Avatar src={p.avatarUrl} alt="" size={32} presence={p.presence} />
        <div className="min-w-0">
          <p className="flex items-center gap-1 truncate text-sm font-medium text-fg">
            {p.name}
            {p.isOwner && <Crown className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Dono do servidor" />}
          </p>
          {p.customStatus && <p className="truncate text-xs text-muted">{p.customStatus}</p>}
        </div>
      </button>

      {open && (
        <div role="dialog" aria-label={`Perfil de ${p.name}`} className="absolute right-full top-0 z-40 mr-2 w-72 shadow-2xl animate-fade-in">
          <ProfileCard
            p={{
              name: p.name,
              username: p.username,
              avatarUrl: p.avatarUrl,
              bannerUrl: p.bannerUrl,
              accentColor: p.accentColor,
              bio: p.bio,
              pronouns: p.pronouns,
              customStatus: p.customStatus,
              presence: p.presence,
            }}
          >
            {!isMe && (
              <Button className="mt-4 w-full" size="sm" onClick={message} loading={pending}>
                <MessageCircle className="h-4 w-4" /> Enviar mensagem
              </Button>
            )}
          </ProfileCard>
        </div>
      )}
    </li>
  );
}
