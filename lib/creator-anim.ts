/**
 * Animações de molduras e efeitos criados por usuários.
 * O que vem do banco passa SEMPRE por sanitizeAnim: só números dentro de
 * limites e cores #rrggbb viram estilo (nada de texto livre no CSS).
 */

export type CreatorMedia = "image" | "video";
export type Blend = "normal" | "screen" | "lighten" | "overlay";

export interface CreatorAnim {
  /** Segundos por volta (0 = parado) */
  spin: number;
  spinReverse: boolean;
  /** Quanto cresce no pulso (0 = sem pulso) */
  pulse: number;
  pulseSec: number;
  /** Altura da flutuação em px (0 = parado) */
  float: number;
  /** Brilho em volta (px) */
  glow: number;
  glowColor: string;
  /** Troca de cores (segundos por ciclo, 0 = desligado) */
  hue: number;
  sparkle: boolean;
  /** Tamanho da moldura em relação à foto */
  scale: number;
  /** Efeitos: transparência e mistura */
  opacity: number;
  blend: Blend;
  /** Efeitos: movimento lento da imagem de fundo */
  drift: boolean;
}

export interface CreatorMeta {
  media: CreatorMedia;
  anim: CreatorAnim;
}

export const DEFAULT_ANIM: CreatorAnim = {
  spin: 0,
  spinReverse: false,
  pulse: 0,
  pulseSec: 2,
  float: 0,
  glow: 0,
  glowColor: "#a855f7",
  hue: 0,
  sparkle: false,
  scale: 1.36,
  opacity: 0.85,
  blend: "normal",
  drift: false,
};

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const COLOR = /^#[0-9a-f]{6}$/i;
const BLENDS: Blend[] = ["normal", "screen", "lighten", "overlay"];

export function sanitizeAnim(raw: unknown): CreatorAnim {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const spin = clamp(r.spin, 0, 60, 0);
  return {
    spin: spin > 0 && spin < 1 ? 1 : spin,
    spinReverse: r.spinReverse === true,
    pulse: clamp(r.pulse, 0, 0.3, 0),
    pulseSec: clamp(r.pulseSec, 0.5, 6, 2),
    float: clamp(r.float, 0, 12, 0),
    glow: clamp(r.glow, 0, 24, 0),
    glowColor: typeof r.glowColor === "string" && COLOR.test(r.glowColor) ? r.glowColor : DEFAULT_ANIM.glowColor,
    hue: clamp(r.hue, 0, 30, 0),
    sparkle: r.sparkle === true,
    scale: clamp(r.scale, 1.05, 1.7, DEFAULT_ANIM.scale),
    opacity: clamp(r.opacity, 0.15, 1, DEFAULT_ANIM.opacity),
    blend: BLENDS.includes(r.blend as Blend) ? (r.blend as Blend) : "normal",
    drift: r.drift === true,
  };
}

export function sanitizeMeta(raw: unknown): CreatorMeta {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { media: r.media === "video" ? "video" : "image", anim: sanitizeAnim(r.anim) };
}

/** Só os campos diferentes do padrão (o que vai para o banco). */
export function compactAnim(a: CreatorAnim): Partial<CreatorAnim> {
  const out: Partial<CreatorAnim> = {};
  for (const k of Object.keys(DEFAULT_ANIM) as (keyof CreatorAnim)[]) {
    if (a[k] !== DEFAULT_ANIM[k]) (out as Record<string, unknown>)[k] = a[k];
  }
  return out;
}

/** Combinações prontas para quem não quer mexer nos detalhes. */
export const ANIM_PRESETS: { id: string; label: string; anim: Partial<CreatorAnim> }[] = [
  { id: "parado", label: "Parado", anim: {} },
  { id: "girar", label: "Girar devagar", anim: { spin: 8 } },
  { id: "pulsar", label: "Pulsar", anim: { pulse: 0.06, pulseSec: 1.6 } },
  { id: "neon", label: "Neon", anim: { glow: 10, pulse: 0.03, pulseSec: 1.2 } },
  { id: "arco-iris", label: "Arco-íris", anim: { hue: 6, spin: 12 } },
  { id: "flutuar", label: "Flutuar", anim: { float: 4 } },
  { id: "magico", label: "Mágico", anim: { spin: 10, glow: 8, sparkle: true, hue: 14 } },
];

export const CREATOR_MAX_BYTES = 4 * 1024 * 1024;
export const CREATOR_TYPES = ["image/png", "image/gif", "image/webp", "image/jpeg", "video/webm", "video/mp4"];
/** Tipos que o bucket aceita direto (JPG vira PNG no estúdio) */
export const CREATOR_UPLOAD_TYPES = ["image/png", "image/gif", "image/webp", "video/webm", "video/mp4"];
export const mediaOf = (mime: string): CreatorMedia => (mime.startsWith("video/") ? "video" : "image");

/** Limites (conferidos no banco) */
export const CREATOR_LIMITS = { pending: 5, month: 10, active: 40 };
