import Link from "next/link";
import { Home } from "lucide-react";

export function HomeSidebar() {
  return (
    <div className="flex flex-col gap-1 p-2">
      <Link
        href="/home"
        className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-fg"
        aria-current="page"
      >
        <Home className="h-5 w-5 text-accent" />
        Início
      </Link>

      <p className="mt-4 px-3 text-[11px] font-bold uppercase tracking-wide text-faint">Mensagens diretas</p>
      <p className="px-3 py-2 text-xs text-muted">
        Suas conversas privadas vão aparecer aqui.
      </p>
    </div>
  );
}
