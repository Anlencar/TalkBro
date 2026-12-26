"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, UserPlus } from "lucide-react";
import { openDmAction } from "@/app/actions/dm";
import { useShell } from "@/components/layout/app-shell";
import { ProfileCard } from "@/components/profile/profile-card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/models";

const COLUMNS =
  "id, username, display_name, avatar_url, banner_url, accent_color, bio, custom_status, presence, pronouns, avatar_decoration, profile_effect, name_style, premium_until, decoration_meta, effect_meta, is_bot";

const CARD_W = 300;
const GAP = 10;

interface Props {
  userId: string | null;
  children: ReactNode;
  className?: string;
  label?: string;
}

/** Abre o cartão de perfil ao clicar na foto ou no nome (usado no chat). */
export function ProfilePopover({ userId, children, className, label }: Props) {
  const { profile: me } = useShell();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<Profile | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Busca o perfil completo só quando o cartão é aberto
  useEffect(() => {
    if (!open || !userId) return;
    let alive = true;
    void getSupabaseBrowserClient()
      .from("profiles")
      .select(COLUMNS)
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error || !data) {
          setOpen(false);
          toast.error("Não foi possível abrir o perfil", friendlyError(error));
        } else setUser(data as unknown as Profile);
      });
    return () => {
      alive = false;
    };
  }, [open, userId, toast]);

  // Mantém o cartão sempre dentro da tela
  useLayoutEffect(() => {
    if (!open || !user) return;
    const place = () => {
      const b = btnRef.current?.getBoundingClientRect();
      if (!b) return;
      const h = cardRef.current?.offsetHeight ?? 360;
      let left = b.right + GAP;
      if (left + CARD_W > window.innerWidth - 8) left = window.innerWidth - CARD_W - 8;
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
  }, [open, user]);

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

  // Autor removido: não há perfil para abrir
  if (!userId) return <span className={className}>{children}</span>;

  const message = () =>
    startTransition(async () => {
      const res = await openDmAction(userId);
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
      .insert({ sender_id: me.id, receiver_id: userId });
    setAdding(false);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else toast.success("Pedido de amizade enviado!");
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          setPos(null);
          setOpen((o) => !o);
        }}
        className={className}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {children}
      </button>

      {open &&
        user &&
        createPortal(
          <div
            ref={cardRef}
            role="dialog"
            aria-label={`Perfil de ${user.display_name || user.username}`}
            className="fixed z-50 shadow-2xl animate-fade-in"
            style={{ width: CARD_W, left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
          >
            <ProfileCard
              p={{
                name: user.display_name || user.username,
                username: user.username,
                avatarUrl: user.avatar_url,
                bannerUrl: user.banner_url,
                accentColor: user.accent_color,
                bio: user.bio,
                pronouns: user.pronouns,
                customStatus: user.custom_status,
                presence: user.presence === "invisible" ? "offline" : user.presence,
                decoration: user.avatar_decoration,
                effect: user.profile_effect,
                nameStyle: user.name_style,
                premiumUntil: user.premium_until,
                decorationMeta: user.decoration_meta,
                effectMeta: user.effect_meta,
              }}
            >
              {user.id !== me.id && !user.is_bot && (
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
    </>
  );
}
