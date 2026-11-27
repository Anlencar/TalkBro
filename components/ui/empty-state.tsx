import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  /** "mascot" = pinguim completo; "head" = cabeça minimalista */
  art?: "mascot" | "head";
}

export function EmptyState({ title, description, action, className, art = "head" }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center animate-slide-up", className)}>
      <div className="relative mb-6">
        <div className="absolute inset-0 -z-10 rounded-full bg-accent/25 blur-2xl" aria-hidden />
        <Image
          src={art === "mascot" ? "/images/branding/talkbro-avatar-default.png" : "/images/branding/talkbro-mascot-head.png"}
          alt=""
          width={art === "mascot" ? 140 : 112}
          height={art === "mascot" ? 140 : 112}
          className={cn(art === "head" && "rounded-3xl")}
          priority
        />
      </div>
      <h2 className="font-display text-xl font-bold text-fg">{title}</h2>
      {description && <p className="mt-2 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
