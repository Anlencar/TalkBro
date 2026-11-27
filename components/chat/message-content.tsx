"use client";

import { memo } from "react";
import { tokenize } from "@/lib/chat/format";
import { cn } from "@/lib/utils";

interface Props {
  content: string;
  meId: string;
  nameOf: (id: string) => string | undefined;
  className?: string;
}

/**
 * Renderiza o texto da mensagem com segurança: tudo é texto do React
 * (escapado). Só links http(s) e menções viram elementos.
 */
export const MessageContent = memo(function MessageContent({ content, meId, nameOf, className }: Props) {
  if (!content) return null;
  const tokens = tokenize(content);
  return (
    <p className={cn("whitespace-pre-wrap break-words text-[15px] leading-relaxed text-fg/95", className)}>
      {tokens.map((t, i) => {
        if (t.type === "text") return <span key={i}>{t.value}</span>;
        if (t.type === "link")
          return (
            <a
              key={i}
              href={t.href}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="text-accent underline-offset-2 hover:underline"
            >
              {t.value}
            </a>
          );
        const name = nameOf(t.userId) ?? "usuário";
        return (
          <span
            key={i}
            className={cn(
              "rounded px-1 font-medium",
              t.userId === meId ? "bg-warning/20 text-warning" : "bg-accent/15 text-accent",
            )}
          >
            @{name}
          </span>
        );
      })}
    </p>
  );
});
