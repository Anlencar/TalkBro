import type { ChatEmbed } from "@/types/chat";

/** Limites (iguais aos da API e da documentação em /desenvolvedor) */
export const EMBED_LIMITS = {
  embeds: 5,
  title: 256,
  description: 4096,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  footer: 2048,
  author: 256,
  total: 6000,
} as const;

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);

/** Só https (sem javascript:, data:, http:) */
export function safeUrl(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 1024) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Limpa embeds vindos de qualquer lugar (API do bot ou banco).
 * Tudo que não é válido é descartado em silêncio.
 */
export function sanitizeEmbeds(raw: unknown): ChatEmbed[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatEmbed[] = [];
  let total = 0;
  for (const item of raw.slice(0, EMBED_LIMITS.embeds)) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
    const author = obj(e.author);
    const footer = obj(e.footer);
    const embed: ChatEmbed = {
      title: str(e.title, EMBED_LIMITS.title),
      description: str(e.description, EMBED_LIMITS.description),
      url: safeUrl(e.url),
      color: typeof e.color === "number" && Number.isInteger(e.color) && e.color >= 0 && e.color <= 0xffffff ? e.color : undefined,
      timestamp: typeof e.timestamp === "string" && !Number.isNaN(Date.parse(e.timestamp)) ? new Date(e.timestamp).toISOString() : undefined,
      author: str(author.name, EMBED_LIMITS.author)
        ? { name: str(author.name, EMBED_LIMITS.author), url: safeUrl(author.url), icon_url: safeUrl(author.icon_url) }
        : undefined,
      footer: str(footer.text, EMBED_LIMITS.footer) ? { text: str(footer.text, EMBED_LIMITS.footer), icon_url: safeUrl(footer.icon_url) } : undefined,
      image: safeUrl(obj(e.image).url) ? { url: safeUrl(obj(e.image).url) } : undefined,
      thumbnail: safeUrl(obj(e.thumbnail).url) ? { url: safeUrl(obj(e.thumbnail).url) } : undefined,
      fields: Array.isArray(e.fields)
        ? e.fields
            .slice(0, EMBED_LIMITS.fields)
            .map((f) => obj(f))
            .filter((f) => str(f.name, EMBED_LIMITS.fieldName) && str(f.value, EMBED_LIMITS.fieldValue))
            .map((f) => ({ name: str(f.name, EMBED_LIMITS.fieldName), value: str(f.value, EMBED_LIMITS.fieldValue), inline: f.inline === true }))
        : undefined,
    };
    total +=
      (embed.title?.length ?? 0) +
      (embed.description?.length ?? 0) +
      (embed.author?.name?.length ?? 0) +
      (embed.footer?.text?.length ?? 0) +
      (embed.fields ?? []).reduce((n, f) => n + (f.name?.length ?? 0) + (f.value?.length ?? 0), 0);
    if (total > EMBED_LIMITS.total) break;
    // Remove chaves vazias para guardar menos
    const clean = Object.fromEntries(Object.entries(embed).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as ChatEmbed;
    if (Object.keys(clean).length) out.push(clean);
  }
  return out;
}

export const embedColor = (c?: number) => (c === undefined ? "var(--tb-accent)" : `#${c.toString(16).padStart(6, "0")}`);
