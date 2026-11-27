import { publicEnv } from "@/lib/env";

/** Emojis próprios do TalkBro (pinguim), usados como :tb_nome: */
export const TB_EMOJIS = [
  { code: "tb_oi", label: "Oi" },
  { code: "tb_pisca", label: "Pisca" },
  { code: "tb_contente", label: "Contente" },
  { code: "tb_irritado", label: "Irritado" },
  { code: "tb_serio", label: "Sério" },
  { code: "tb_berrando", label: "Berrando" },
  { code: "tb_amei", label: "Amei" },
  { code: "tb_brilhando", label: "Brilhando" },
  { code: "tb_fofo", label: "Fofo" },
  { code: "tb_beijinho", label: "Beijinho" },
  { code: "tb_tedio", label: "Tédio" },
  { code: "tb_dormindo", label: "Dormindo" },
  { code: "tb_confuso", label: "Confuso" },
  { code: "tb_joinha", label: "Joinha" },
  { code: "tb_deslike", label: "Deslike" },
  { code: "tb_oculos", label: "Óculos" },
  { code: "tb_chocado", label: "Chocado" },
  { code: "tb_medo", label: "Medo" },
  { code: "tb_raiva", label: "Raiva" },
  { code: "tb_bufando", label: "Bufando" },
  { code: "tb_lingua", label: "Língua" },
  { code: "tb_malvado", label: "Malvado" },
  { code: "tb_corado", label: "Corado" },
  { code: "tb_espiando", label: "Espiando" },
  { code: "tb_coracao", label: "Coração" },
  { code: "tb_brilho", label: "Brilho" },
  { code: "tb_laco", label: "Laço" },
  { code: "tb_marrento", label: "Marrento" },
  { code: "tb_mascara", label: "Máscara" },
  { code: "tb_bubbletea", label: "Bubble tea" },
  { code: "tb_hamburguer", label: "Hambúrguer" },
  { code: "tb_biscoito", label: "Biscoito" },
  { code: "tb_beijo", label: "Beijo" },
  { code: "tb_nervoso", label: "Nervoso" },
  { code: "tb_hmm", label: "Hmm" },
  { code: "tb_animado", label: "Animado" },
  { code: "tb_timido", label: "Tímido" },
  { code: "tb_pensando", label: "Pensando" },
  { code: "tb_estrela", label: "Estrela" },
  { code: "tb_ninja", label: "Ninja" },
  { code: "tb_triste", label: "Triste" },
  { code: "tb_xd", label: "XD" },
  { code: "tb_fogo", label: "Fogo" },
  { code: "tb_sonolento", label: "Sonolento" },
  { code: "tb_rei", label: "Rei" },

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

/** Emoji personalizado de servidor: texto <:nome:id>, arquivo no bucket público "emojis". */
export interface ServerEmoji {
  id: string;
  name: string;
  animated?: boolean;
}

export const customEmojiSrc = (id: string) => `${publicEnv.supabaseUrl}/storage/v1/object/public/emojis/${id}`;
export const customEmojiToken = (e: { id: string; name: string }) => `<:${e.name}:${e.id}>`;

/**
 * No campo de texto os emojis do servidor aparecem como :nome: (fácil de ler);
 * ao enviar, viram <:nome:id> para funcionar em qualquer lugar.
 */
export function encodeServerEmojis(text: string, emojis: ServerEmoji[]): string {
  if (!emojis.length) return text;
  const byName = new Map(emojis.map((e) => [e.name.toLowerCase(), e]));
  return text.replace(/(^|[^<\w]):([a-zA-Z0-9_]{2,32}):/g, (m, pre: string, name: string) => {
    const e = byName.get(name.toLowerCase());
    return e ? `${pre}${customEmojiToken(e)}` : m;
  });
}

export const UNICODE_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥", "🎉", "👀", "💜", "😎", "🙏", "💀"];
