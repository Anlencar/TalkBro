import { customEmojiSrc, isTbEmojiCode, tbEmojiSrc } from "./emojis";

/**
 * Utilitários puros do chat (sem React) — testáveis com Vitest.
 */

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 10;

export const ALLOWED_FILE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "audio/ogg",
  "audio/webm",
  "application/pdf",
  "text/plain",
  "application/zip",
] as const;

export const QUICK_REACTIONS = [":tb_rindo:", ":tb_apaixonado:", ":tb_estiloso:", ":tb_chorando:", "👍", "🔥", "😂", "💜"] as const;

export type FileCheck = { ok: true } | { ok: false; reason: string };

export function checkFile(file: { name: string; size: number; type: string }): FileCheck {
  if (file.size <= 0) return { ok: false, reason: `"${file.name}" está vazio.` };
  if (file.size > MAX_FILE_BYTES) return { ok: false, reason: `"${file.name}" passa de 25 MB.` };
  if (!(ALLOWED_FILE_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, reason: `Tipo de arquivo não permitido: "${file.name}".` };
  }
  return { ok: true };
}

/** Nome seguro para o caminho no Storage (sem barras, acentos ou espaços). */
export function safeFileName(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+/, "")
    .slice(-80);
  return base || "arquivo";
}

const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/**
 * Converte "@usuario" digitado no composer em "<@uuid>" quando o usuário
 * existe na lista fornecida (comparação sem diferenciar maiúsculas).
 */
export function encodeMentions(text: string, users: { id: string; username: string }[]): string {
  if (!users.length) return text;
  const byName = new Map(users.map((u) => [u.username.toLowerCase(), u.id]));
  return text.replace(/(^|[\s(])@([a-zA-Z0-9_.]{3,32})(?=$|[\s,.!?;:)])/g, (match, pre: string, name: string) => {
    const id = byName.get(name.toLowerCase());
    return id ? `${pre}<@${id}>` : match;
  });
}

/** Mostra "<@uuid>" como "@usuario" ao editar uma mensagem existente. */
export function decodeMentions(text: string, nameOf: (id: string) => string | undefined): string {
  return text.replace(new RegExp(`<@(${UUID})>`, "g"), (m, id: string) => {
    const n = nameOf(id);
    return n ? `@${n}` : m;
  });
}

export type Token =
  | { type: "text"; value: string }
  | { type: "mention"; userId: string }
  | { type: "link"; href: string; value: string }
  | { type: "emoji"; code: string; src: string };

/** Quebra o texto em pedaços seguros para renderizar (nunca como HTML). */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const re = new RegExp(`<@(${UUID})>|(https?:\\/\\/[^\\s<>"']+)|:(tb_[a-z_]+):|<:([a-zA-Z0-9_]{2,32}):(${UUID})>`, "g");
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) tokens.push({ type: "text", value: text.slice(last, m.index) });
    if (m[4] && m[5]) {
      tokens.push({ type: "emoji", code: m[4], src: customEmojiSrc(m[5]) });
    } else if (m[3]) {
      if (isTbEmojiCode(m[3])) tokens.push({ type: "emoji", code: m[3], src: tbEmojiSrc(m[3]) });
      else tokens.push({ type: "text", value: m[0] });
    } else if (m[1]) {
      tokens.push({ type: "mention", userId: m[1] });
    } else if (m[2]) {
      // Remove pontuação final comum que não faz parte do link
      let href = m[2];
      const trail = href.match(/[.,!?;:)]+$/)?.[0] ?? "";
      if (trail) href = href.slice(0, -trail.length);
      tokens.push({ type: "link", href, value: href });
      if (trail) tokens.push({ type: "text", value: trail });
    }
    last = re.lastIndex;
  }
  if (last < text.length) tokens.push({ type: "text", value: text.slice(last) });
  return tokens;
}

/** Duas mensagens seguidas do mesmo autor em até 5 min ficam agrupadas. */
export function isGrouped(
  prev: { author_id: string | null; created_at: string } | undefined,
  cur: { author_id: string | null; created_at: string },
): boolean {
  if (!prev || prev.author_id !== cur.author_id) return false;
  return new Date(cur.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60 * 1000;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = formatTime(iso);
  if (sameDay) return `Hoje às ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Ontem às ${time}`;
  return `${d.toLocaleDateString("pt-BR")} ${time}`;
}

export function formatDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (d.toDateString() === now.toDateString()) return "Hoje";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Ordena por (created_at, id) — mesma ordem do índice do banco. */
export function compareMessages(a: { created_at: string; id: string }, b: { created_at: string; id: string }) {
  if (a.created_at === b.created_at) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  return a.created_at < b.created_at ? -1 : 1;
}
