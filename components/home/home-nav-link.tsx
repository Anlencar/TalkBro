"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home } from "lucide-react";
import { cn } from "@/lib/utils";

export function HomeNavLink() {
  const active = usePathname() === "/home";
  return (
    <Link
      href="/home"
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold",
        active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
      )}
    >
      <Home className="h-5 w-5 text-accent" />
      Início
    </Link>
  );
}
