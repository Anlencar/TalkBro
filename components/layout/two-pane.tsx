"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ServerRail } from "./server-rail";
import { VoiceDock } from "@/components/voice/voice-dock";
import { UserPanel } from "./user-panel";

interface TwoPaneProps {
  sidebar: ReactNode;
  /** Cabeçalho do conteúdo (título do canal, etc.) */
  header: ReactNode;
  /** Painel da direita (membros) — só em telas largas */
  aside?: ReactNode;
  /** O conteúdo controla a própria rolagem (ex.: chat) */
  fill?: boolean;
  children: ReactNode;
}

/**
 * Layout de seção: barra lateral (canais/conversas) + conteúdo.
 * No celular a barra lateral vira uma gaveta que inclui a lista de servidores,
 * em vez de simplesmente encolher a interface de desktop.
 */
export function TwoPane({ sidebar, header, aside, fill, children }: TwoPaneProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setDrawerOpen(false), [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const sidebarColumn = (
    <div className="flex h-full w-64 flex-col overflow-hidden bg-surface md:tb-panel">
      <div className="min-h-0 flex-1 overflow-y-auto">{sidebar}</div>
      <VoiceDock />
      <UserPanel />
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="hidden shrink-0 md:flex">{sidebarColumn}</aside>

      {/* Gaveta móvel */}
      <div
        className={cn("fixed inset-0 z-40 md:hidden", drawerOpen ? "pointer-events-auto" : "pointer-events-none")}
        aria-hidden={!drawerOpen}
      >
        <div
          onClick={() => setDrawerOpen(false)}
          className={cn("absolute inset-0 bg-black/60 transition-opacity", drawerOpen ? "opacity-100" : "opacity-0")}
        />
        <div
          className={cn(
            "absolute inset-y-0 left-0 flex shadow-2xl transition-transform duration-200 ease-out",
            drawerOpen ? "translate-x-0" : "-translate-x-full",
          )}
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <ServerRail className="flex" />
          {sidebarColumn}
        </div>
      </div>

      <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-surface md:tb-panel">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 md:px-5">
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-fg md:hidden"
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menu"
            aria-expanded={drawerOpen}
          >
            {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2">{header}</div>
        </header>
        <div className="flex min-h-0 flex-1">
          <div className={cn("min-w-0 flex-1", fill ? "flex flex-col overflow-hidden" : "overflow-y-auto")}>{children}</div>
        </div>
      </section>
      {aside && <aside className="tb-panel hidden w-64 shrink-0 overflow-y-auto xl:block">{aside}</aside>}
    </>
  );
}
