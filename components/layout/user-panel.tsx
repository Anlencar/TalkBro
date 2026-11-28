"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { LogOut, Moon, Settings, Sun } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { useTheme } from "@/components/providers/theme-provider";
import { Avatar, PRESENCE_LABEL } from "@/components/ui/avatar";
import { useToast } from "@/components/ui/toaster";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { visibleItem } from "@/lib/shop";
import { cn, displayNameOf } from "@/lib/utils";
import type { PresenceStatus } from "@/types/models";
import { useShell } from "./app-shell";

const STATUSES: PresenceStatus[] = ["online", "idle", "dnd", "invisible"];
const dotColor: Record<PresenceStatus, string> = {
  online: "bg-success",
  idle: "bg-warning",
  dnd: "bg-danger",
  invisible: "bg-faint",
};

export function UserPanel() {
  const { profile } = useShell();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [presence, setPresence] = useState<PresenceStatus>(profile.presence);
  const [, startTransition] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setPresence(profile.presence), [profile.presence]);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [menuOpen]);

  const changePresence = (status: PresenceStatus) => {
    const previous = presence;
    setPresence(status); // otimista
    setMenuOpen(false);
    startTransition(async () => {
      const { error } = await getSupabaseBrowserClient().from("profiles").update({ presence: status }).eq("id", profile.id);
      if (error) {
        setPresence(previous);
        toast.error("Não foi possível alterar o status", friendlyError(error));
      } else {
        router.refresh();
      }
    });
  };

  return (
    <div className="relative flex h-14 shrink-0 items-center gap-2 border-t border-line bg-bg/60 px-2" ref={menuRef}>
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left transition hover:bg-surface-2"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <Avatar
          src={profile.avatar_url}
          alt=""
          size={34}
          presence={presence}
          decoration={visibleItem(profile.avatar_decoration, profile.premium_until)}
          decorationMeta={profile.decoration_meta}
        />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-fg">{displayNameOf(profile)}</span>
          <span className="block truncate text-xs text-muted">{profile.custom_status || PRESENCE_LABEL[presence]}</span>
        </span>
      </button>

      <button
        type="button"
        onClick={toggle}
        className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-fg"
        aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
        title={theme === "dark" ? "Tema claro" : "Tema escuro"}
      >
        {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <Link
        href="/settings"
        className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-fg"
        aria-label="Configurações"
        title="Configurações"
      >
        <Settings className="h-4 w-4" />
      </Link>

      <form action={signOutAction}>
        <button
          type="submit"
          className="rounded-lg p-2 text-muted transition hover:bg-danger/10 hover:text-danger"
          aria-label="Sair da conta"
          title="Sair"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </form>

      {menuOpen && (
        <div
          role="menu"
          className="absolute bottom-16 left-2 right-2 z-50 rounded-xl border border-line bg-surface p-1.5 shadow-2xl animate-slide-up"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-faint">
            @{profile.username}
          </p>
          {STATUSES.map((s) => (
            <button
              key={s}
              role="menuitemradio"
              aria-checked={presence === s}
              onClick={() => changePresence(s)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition hover:bg-surface-2",
                presence === s ? "text-fg" : "text-muted",
              )}
            >
              <span className={cn("h-2.5 w-2.5 rounded-full", dotColor[s])} />
              {PRESENCE_LABEL[s]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
