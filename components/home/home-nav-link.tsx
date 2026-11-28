"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ShieldCheck, Store, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/home", label: "Início", icon: Home },
  { href: "/friends", label: "Amigos", icon: Users },
  { href: "/shop", label: "Loja", icon: Store },
] as const;

export function HomeNavLink({ pendingFriends = 0, isAdmin = false }: { pendingFriends?: number; isAdmin?: boolean }) {
  const path = usePathname();
  const links: ReadonlyArray<{ href: string; label: string; icon: typeof Home }> = isAdmin
    ? [...LINKS, { href: "/admin", label: "Admin", icon: ShieldCheck }]
    : LINKS;
  return (
    <nav aria-label="Atalhos" className="flex flex-col gap-0.5">
      {links.map(({ href, label, icon: Icon }) => {
        const active = path === href || path.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition",
              active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <Icon className="h-5 w-5 text-accent" />
            {label}
            {href === "/friends" && pendingFriends > 0 && (
              <span className="ml-auto rounded-full bg-danger px-1.5 text-[11px] font-bold text-white" aria-label={`${pendingFriends} pedidos`}>
                {pendingFriends}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
