"use client";

import { memo } from "react";
import { tokenize } from "@/lib/chat/format";
import { cn } from "@/lib/utils";

interface Props {
  content: string;
  meId: string;
  nameOf: (id: string) => string | undefined;
  className?: string;
  /** Mensagem própria (balão roxo): ajusta cores de link e menção */
  mine?: boolean;
}

/**
 * Renderiza o texto da mensagem com segurança: tudo é texto do React
 * (escapado). Só links http(s), menções e emojis do TalkBro viram elementos.
 */
export const MessageContent = memo(function MessageContent({ content, meId, nameOf, className, mine }: Props) {
  if (!content) return null;
  const tokens = tokenize(content);
  // Só emojis → aparecem grandes
  const jumbo = tokens.length <= 6 && tokens.every((t) => t.type === "emoji" || (t.type === "text" && !t.value.trim()));
  return (
    <p className={cn("whitespace-pre-wrap break-words text-[15px] leading-relaxed", className)}>
      {tokens.map((t, i) => {
        if (t.type === "text") return <span key={i}>{t.value}</span>;
        if (t.type === "emoji")
          return (
            // eslint-disable-next-line @next/next/no-img-element -- emoji pequeno e local
            <img
              key={i}
              src={t.src}
              alt={`:${t.code}:`}
              title={`:${t.code}:`}
              className={cn("inline-block align-middle", jumbo ? "h-14 w-14" : "mx-0.5 h-6 w-6")}
              draggable={false}
              loading="lazy"
            />
          );
        if (t.type === "link")
          return (
            <a
              key={i}
              href={t.href}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className={cn("underline-offset-2 hover:underline", mine ? "font-medium text-white underline" : "text-accent")}
            >
              {t.value}
            </a>
          );
        const name = nameOf(t.userId) ?? "usuário";
        return (
          <span
            key={i}
            className={cn(
              "rounded-md px-1 font-semibold",
              mine ? "bg-white/20 text-white" : t.userId === meId ? "bg-warning/20 text-warning" : "bg-accent/15 text-accent",
            )}
          >
            @{name}
          </span>
        );
      })}
    </p>
  );
});

/**
 * Versão de uma linha (prévia da resposta): emojis pequenos, menções com
 * nome, sem links clicáveis.
 */
export function InlineContent({ content, nameOf }: { content: string; nameOf: (id: string) => string | undefined }) {
  const tokens = tokenize(content.replace(/\s+/g, " "));
  return (
    <span className="truncate">
      {tokens.map((t, i) => {
        if (t.type === "emoji")
          return (
            // eslint-disable-next-line @next/next/no-img-element -- emoji pequeno
            <img key={i} src={t.src} alt={`:${t.code}:`} className="mx-px inline-block h-4 w-4 align-[-3px]" draggable={false} />
          );
        if (t.type === "mention") return <span key={i}>@{nameOf(t.userId) ?? "usuário"}</span>;
        return <span key={i}>{t.value}</span>;
      })}
    </span>
  );
}
