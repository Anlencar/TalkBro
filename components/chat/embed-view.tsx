/* eslint-disable @next/next/no-img-element -- imagens externas enviadas por bots (só https) */
import { embedColor, sanitizeEmbeds } from "@/lib/chat/embeds";
import { cn } from "@/lib/utils";
import type { ChatEmbed } from "@/types/chat";
import { MessageContent } from "./message-content";

/** Mensagem estilizada de bot (cartão com barra colorida, campos, imagem…) */
export function EmbedView({ embed: e, nameOf }: { embed: ChatEmbed; nameOf?: (id: string) => string | undefined }) {
  const inlineFields = e.fields ?? [];
  return (
    <div
      className="relative grid max-w-[min(32rem,100%)] gap-2 overflow-hidden rounded-xl border border-line bg-surface-2 py-3 pl-4 pr-3"
      style={{ borderLeft: `4px solid ${embedColor(e.color)}` }}
    >
      <div className={cn("grid gap-2", e.thumbnail && "grid-cols-[1fr_auto]")}>
        <div className="min-w-0 space-y-1.5">
          {e.author?.name && (
            <div className="flex items-center gap-2 text-xs font-semibold">
              {e.author.icon_url && <img src={e.author.icon_url} alt="" className="h-6 w-6 rounded-full object-cover" referrerPolicy="no-referrer" />}
              {e.author.url ? (
                <a href={e.author.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">
                  {e.author.name}
                </a>
              ) : (
                <span>{e.author.name}</span>
              )}
            </div>
          )}
          {e.title &&
            (e.url ? (
              <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="block font-bold text-accent hover:underline">
                {e.title}
              </a>
            ) : (
              <p className="font-bold">{e.title}</p>
            ))}
          {e.description && (
            <div className="text-sm text-fg/90">
              <MessageContent content={e.description} meId="" nameOf={nameOf ?? (() => undefined)} mine={false} />
            </div>
          )}
          {inlineFields.length > 0 && (
            <div className="grid grid-cols-6 gap-x-3 gap-y-2 pt-1">
              {inlineFields.map((f, i) => (
                <div key={i} className={cn("min-w-0", f.inline ? "col-span-6 sm:col-span-2" : "col-span-6")}>
                  <p className="text-xs font-bold">{f.name}</p>
                  <div className="text-sm text-fg/85">
                    <MessageContent content={f.value ?? ""} meId="" nameOf={nameOf ?? (() => undefined)} mine={false} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {e.thumbnail?.url && (
          <img src={e.thumbnail.url} alt="" className="h-20 w-20 rounded-lg object-cover" referrerPolicy="no-referrer" loading="lazy" />
        )}
      </div>
      {e.image?.url && (
        <img src={e.image.url} alt="" className="max-h-80 w-full rounded-lg object-cover" referrerPolicy="no-referrer" loading="lazy" />
      )}
      {(e.footer?.text || e.timestamp) && (
        <div className="flex items-center gap-2 text-[11px] text-muted">
          {e.footer?.icon_url && <img src={e.footer.icon_url} alt="" className="h-4 w-4 rounded-full object-cover" referrerPolicy="no-referrer" />}
          <span>
            {e.footer?.text}
            {e.footer?.text && e.timestamp ? " • " : ""}
            {e.timestamp && new Date(e.timestamp).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          </span>
        </div>
      )}
    </div>
  );
}

export function EmbedList({ embeds, nameOf, className }: { embeds: unknown; nameOf?: (id: string) => string | undefined; className?: string }) {
  const list = sanitizeEmbeds(embeds);
  if (!list.length) return null;
  return (
    <div className={cn("mt-1.5 flex flex-col gap-2", className)}>
      {list.map((e, i) => (
        <EmbedView key={i} embed={e} nameOf={nameOf} />
      ))}
    </div>
  );
}
