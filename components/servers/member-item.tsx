"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Crown, MessageCircle, UserPlus } from "lucide-react";
import { openDmAction } from "@/app/actions/dm";
import { useShell } from "@/components/layout/app-shell";
import { ProfileCard } from "@/components/profile/profile-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import { nameClass, visibleItem } from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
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
  decoration?: string | null;
  effect?: string | null;
  nameStyle?: string | null;
  premiumUntil?: string | null;
  decorationMeta?: unknown;
  effectMeta?: unknown;
}

const CARD_W = 300;
const GAP = 10;

export function MemberItem(p: Props) {
  const { profile } = useShell();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const toast = useToast();
  const isMe = profile.id === p.userId;
  const deco = visibleItem(p.decoration, p.premiumUntil);
  const nameStyle = visibleItem(p.nameStyle, p.premiumUntil);

  // Posiciona o cartão sempre dentro da tela (à esquerda do membro; se não
  // couber, à direita; e nunca passando do topo/rodapé)
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = btnRef.current?.getBoundingClientRect();
      const h = cardRef.current?.offsetHeight ?? 360;
      if (!b) return;
      let left = b.left - CARD_W - GAP;
      if (left < 8) left = Math.min(b.right + GAP, window.innerWidth - CARD_W - 8);
      const top = Math.max(8, Math.min(b.top, window.innerHeight - h - 8));
      setPos({ left: Math.max(8, left), top });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !cardRef.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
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

  const addFriend = async () => {
    setAdding(true);
    const { error } = await getSupabaseBrowserClient()
      .from("friendship_requests")
      .insert({ sender_id: profile.id, receiver_id: p.userId });
    setAdding(false);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else toast.success("Pedido de amizade enviado!");
  };

  return (
    <li className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          setPos(null);
          setOpen((o) => !o);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-surface-2"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Avatar src={p.avatarUrl} alt="" size={32} presence={p.presence} decoration={deco} decorationMeta={p.decorationMeta} />
        <div className="min-w-0">
          <p className="flex items-center gap-1 truncate text-sm font-medium text-fg">
            <span className={cn("truncate", nameClass(nameStyle))}>{p.name}</span>
            {p.isOwner && <Crown className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Dono do servidor" />}
          </p>
          {p.customStatus && <p className="truncate text-xs text-muted">{p.customStatus}</p>}
        </div>
      </button>

      {open &&
        createPortal(
          <div
            ref={cardRef}
            role="dialog"
            aria-label={`Perfil de ${p.name}`}
            className="fixed z-50 shadow-2xl animate-fade-in"
            style={{ width: CARD_W, left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
          >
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
                decoration: p.decoration,
                effect: p.effect,
                nameStyle: p.nameStyle,
                premiumUntil: p.premiumUntil,
                decorationMeta: p.decorationMeta,
                effectMeta: p.effectMeta,
              }}
            >
              {!isMe && (
                <div className="mt-4 flex gap-2">
                  <Button className="flex-1" size="sm" onClick={message} loading={pending}>
                    <MessageCircle className="h-4 w-4" /> Mensagem
                  </Button>
                  <Button size="sm" variant="secondary" onClick={addFriend} loading={adding} title="Adicionar amigo">
                    <UserPlus className="h-4 w-4" /> Amigo
                  </Button>
                </div>
              )}
            </ProfileCard>
          </div>,
          document.body,
        )}
    </li>
  );
}
