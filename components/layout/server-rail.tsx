"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogIn, Plus } from "lucide-react";
import { CreateServerModal } from "@/components/servers/create-server-modal";
import { JoinServerModal } from "@/components/servers/join-server-modal";
import { cn, initials } from "@/lib/utils";
import { useShell } from "./app-shell";

function RailItem({
  href,
  label,
  active,
  children,
}: {
  href: string;
  label: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="group relative flex justify-center">
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1/2 w-1 -translate-y-1/2 rounded-r-full bg-fg transition-all duration-200",
          active ? "h-10" : "h-0 group-hover:h-5",
        )}
      />
      <Link
        href={href}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        title={label}
        className={cn(
          "flex h-12 w-12 items-center justify-center overflow-hidden transition-all duration-200",
          active ? "rounded-2xl shadow-glow" : "rounded-3xl hover:rounded-2xl",
        )}
      >
        {children}
      </Link>
    </li>
  );
}

function RailButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <li className="flex justify-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className="flex h-12 w-12 items-center justify-center rounded-3xl bg-surface-2 text-success transition-all duration-200 hover:rounded-2xl hover:bg-success hover:text-white"
      >
        {children}
      </button>
    </li>
  );
}

export function ServerRail({ className }: { className?: string }) {
  const { servers } = useShell();
  const pathname = usePathname();
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const isHome = pathname === "/home" || pathname.startsWith("/home/");

  return (
    <nav aria-label="Servidores" className={cn("w-[72px] shrink-0 flex-col bg-bg py-3", className)}>
      <ul className="flex flex-1 flex-col gap-2 overflow-y-auto">
        <RailItem href="/home" label="Início" active={isHome}>
          <Image src="/images/branding/talkbro-icon.png" alt="" width={48} height={48} priority />
        </RailItem>

        <li aria-hidden className="mx-auto my-1 h-0.5 w-8 rounded-full bg-line" />

        {servers.map((s) => {
          const active = pathname.startsWith(`/servers/${s.id}`);
          return (
            <RailItem key={s.id} href={`/servers/${s.id}`} label={s.name} active={active}>
              {s.icon_url ? (
                <Image src={s.icon_url} alt="" width={48} height={48} className="h-full w-full object-cover" unoptimized />
              ) : (
                <span
                  className={cn(
                    "flex h-full w-full items-center justify-center text-sm font-bold transition-colors",
                    active ? "bg-accent text-white" : "bg-surface-2 text-fg group-hover:bg-accent group-hover:text-white",
                  )}
                >
                  {initials(s.name)}
                </span>
              )}
            </RailItem>
          );
        })}

        <RailButton label="Criar um servidor" onClick={() => setCreateOpen(true)}>
          <Plus className="h-6 w-6" />
        </RailButton>
        <RailButton label="Entrar com convite" onClick={() => setJoinOpen(true)}>
          <LogIn className="h-5 w-5" />
        </RailButton>
      </ul>

      <CreateServerModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <JoinServerModal open={joinOpen} onClose={() => setJoinOpen(false)} />
    </nav>
  );
}
