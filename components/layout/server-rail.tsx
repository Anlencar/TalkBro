"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Compass, LogIn, Plus } from "lucide-react";
import { CreateServerModal } from "@/components/servers/create-server-modal";
import { JoinServerModal } from "@/components/servers/join-server-modal";
import { TB_GIFT_ICON } from "@/lib/shop";
import { cn, initials } from "@/lib/utils";
import { useShell } from "./app-shell";

function DockLink({ href, label, active, children }: { href: string; label: string; active: boolean; children: React.ReactNode }) {
  return (
    <li className="group relative flex justify-center">
      <Link
        href={href}
        aria-label={label}
        title={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl transition-all duration-200",
          active
            ? "ring-2 ring-accent ring-offset-2 ring-offset-surface"
            : "opacity-80 hover:-translate-y-0.5 hover:opacity-100",
        )}
      >
        {children}
      </Link>
      {active && <span aria-hidden className="absolute -bottom-1.5 h-1 w-4 rounded-full bg-accent" />}
    </li>
  );
}

function DockButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <li className="group relative flex justify-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className="flex h-12 w-12 items-center justify-center rounded-2xl border border-dashed border-line text-muted transition hover:border-accent hover:bg-accent/10 hover:text-accent"
      >
        {children}
      </button>
    </li>
  );
}

/** Dock de servidores (lado esquerdo). */
export function ServerRail({ className }: { className?: string }) {
  const { servers } = useShell();
  const pathname = usePathname();
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const isHome = pathname === "/home" || pathname.startsWith("/dm/") || pathname === "/settings";

  return (
    <nav aria-label="Servidores" className={cn("w-[76px] shrink-0 flex-col bg-surface py-3 md:tb-panel", className)}>
      <ul className="flex flex-col gap-3">
        <DockLink href="/home" label="Início e mensagens" active={isHome}>
          <Image src="/images/branding/talkbro-icon.png" alt="" width={48} height={48} priority />
        </DockLink>
        <DockLink href="/discover" label="Descobrir comunidades" active={pathname === "/discover"}>
          <span className="flex h-full w-full items-center justify-center bg-surface-2 text-accent">
            <Compass className="h-6 w-6" />
          </span>
        </DockLink>
        <DockLink href="/shop" label="Loja e Imperador" active={pathname === "/shop"}>
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent/30 to-surface-2">
            <Image src={TB_GIFT_ICON} alt="" width={40} height={40} />
          </span>
        </DockLink>
      </ul>

      <div aria-hidden className="mx-auto my-3 h-px w-8 bg-line" />

      <ul className="flex flex-1 flex-col gap-3 overflow-y-auto py-1">
        {servers.map((s) => {
          const active = pathname.startsWith(`/servers/${s.id}`);
          return (
            <DockLink key={s.id} href={`/servers/${s.id}`} label={s.name} active={active}>
              {s.icon_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- ícone pode ser GIF animado
                <img src={s.icon_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent to-accent-strong text-sm font-bold text-white">
                  {initials(s.name)}
                </span>
              )}
            </DockLink>
          );
        })}
        <DockButton label="Criar um servidor" onClick={() => setCreateOpen(true)}>
          <Plus className="h-6 w-6" />
        </DockButton>
        <DockButton label="Entrar com convite" onClick={() => setJoinOpen(true)}>
          <LogIn className="h-5 w-5" />
        </DockButton>
      </ul>

      <CreateServerModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <JoinServerModal open={joinOpen} onClose={() => setJoinOpen(false)} />
    </nav>
  );
}
