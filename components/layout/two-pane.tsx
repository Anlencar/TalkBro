"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ServerRail } from "./server-rail";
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
    <div className="flex h-full w-60 flex-col bg-surface">
      <div className="min-h-0 flex-1 overflow-y-auto">{sidebar}</div>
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

      <section className="flex min-w-0 flex-1 flex-col bg-surface-2/40">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface/60 px-3 backdrop-blur md:px-4">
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
          {aside && <aside className="hidden w-60 shrink-0 overflow-y-auto border-l border-line bg-surface xl:block">{aside}</aside>}
        </div>
      </section>
    </>
  );
}
