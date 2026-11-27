/** Emojis próprios do TalkBro (pinguim), usados como :tb_nome: */
export const TB_EMOJIS = [
  { code: "tb_rindo", label: "Rindo" },
  { code: "tb_feliz", label: "Feliz" },
  { code: "tb_piscadinha", label: "Piscadinha" },
  { code: "tb_apaixonado", label: "Apaixonado" },
  { code: "tb_estiloso", label: "Estiloso" },
  { code: "tb_convencido", label: "Convencido" },
  { code: "tb_desconfiado", label: "Desconfiado" },
  { code: "tb_neutro", label: "Neutro" },
  { code: "tb_chorando", label: "Chorando" },
  { code: "tb_bravo", label: "Bravo" },
  { code: "tb_morto", label: "Morto" },
] as const;

const CODES = new Set<string>(TB_EMOJIS.map((e) => e.code));

/** ":tb_rindo:" → "tb_rindo" (ou null se não for um emoji do TalkBro) */
export function tbEmojiCode(value: string): string | null {
  const m = value.match(/^:(tb_[a-z_]+):$/);
  return m && CODES.has(m[1]!) ? m[1]! : null;
}

export const tbEmojiSrc = (code: string) => `/images/emojis/${code}.png`;
export const isTbEmojiCode = (code: string) => CODES.has(code);

export const UNICODE_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥", "🎉", "👀", "💜", "😎", "🙏", "💀"];
