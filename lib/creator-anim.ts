/**
 * Animações de molduras e efeitos criados por usuários.
 * O que vem do banco passa SEMPRE por sanitizeAnim: só números dentro de
 * limites e cores #rrggbb viram estilo (nada de texto livre no CSS).
 */

export type CreatorMedia = "image" | "video";
export type Blend = "normal" | "screen" | "lighten" | "overlay";
export type Ease = "linear" | "ease-in-out" | "ease-in" | "ease-out";

/** Um ponto da linha do tempo: em t% do ciclo a arte está assim. */
export interface Keyframe {
  /** Momento no ciclo (0–100%) */
  t: number;
  /** Deslocamento em % do tamanho */
  x: number;
  y: number;
  /** Tamanho (1 = normal) */
  s: number;
  /** Rotação em graus */
  r: number;
  /** Opacidade (0–1) */
  o: number;
}

export const MAX_KEYFRAMES = 8;
export const MAX_LAYERS = 5;
export const LAYER_MAX_BYTES = 4 * 1024 * 1024;
export const LAYER_TYPES = ["image/png", "image/gif", "image/webp"];

/** Asset extra (camada) com posição e linha do tempo próprias. */
export interface Layer {
  /** Número do arquivo: frames/{id}__{n} */
  n: number;
  /** Nome que o criador vê no editor */
  label: string;
  x: number;
  y: number;
  /** Largura em relação à área (0.05–1.5) */
  size: number;
  r: number;
  o: number;
  /** Segundos por volta (0 = parado) */
  spin: number;
  /** Na frente ou atrás da arte principal */
  front: boolean;
  keys: Keyframe[];
  keyDur: number;
  keyEase: Ease;
}
export const DEFAULT_KEY: Omit<Keyframe, "t"> = { x: 0, y: 0, s: 1, r: 0, o: 1 };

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
  /** Posição base da arte (% do tamanho) */
  x: number;
  y: number;
  /** Zoom da arte nos efeitos */
  zoom: number;
  /** Linha do tempo (2 ou mais pontos = animação por keyframes) */
  keys: Keyframe[];
  /** Duração de um ciclo da linha do tempo (s) */
  keyDur: number;
  keyEase: Ease;
  /** Assets extras */
  layers: Layer[];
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
  x: 0,
  y: 0,
  zoom: 1,
  keys: [],
  keyDur: 3,
  keyEase: "ease-in-out",
  layers: [],
};

export const newLayer = (n: number, label: string): Layer => ({
  n,
  label: label.slice(0, 30),
  x: 0,
  y: -30,
  size: 0.3,
  r: 0,
  o: 1,
  spin: 0,
  front: true,
  keys: [],
  keyDur: 3,
  keyEase: "ease-in-out",
});

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const COLOR = /^#[0-9a-f]{6}$/i;
const BLENDS: Blend[] = ["normal", "screen", "lighten", "overlay"];
const EASES: Ease[] = ["linear", "ease-in-out", "ease-in", "ease-out"];
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

export function sanitizeKeys(raw: unknown): Keyframe[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MAX_KEYFRAMES)
    .map((k) => {
      const o = (k && typeof k === "object" ? k : {}) as Record<string, unknown>;
      return {
        t: round(clamp(o.t, 0, 100, 0), 1),
        x: round(clamp(o.x, -50, 50, 0), 1),
        y: round(clamp(o.y, -50, 50, 0), 1),
        s: round(clamp(o.s, 0.05, 6, 1)),
        r: round(clamp(o.r, -720, 720, 0), 0),
        o: round(clamp(o.o, 0, 1, 1)),
      };
    })
    .sort((a, b) => a.t - b.t);
}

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
    scale: round(clamp(r.scale, 0.3, 3, DEFAULT_ANIM.scale)),
    opacity: clamp(r.opacity, 0.15, 1, DEFAULT_ANIM.opacity),
    blend: BLENDS.includes(r.blend as Blend) ? (r.blend as Blend) : "normal",
    drift: r.drift === true,
    x: round(clamp(r.x, -50, 50, 0), 1),
    y: round(clamp(r.y, -50, 50, 0), 1),
    zoom: round(clamp(r.zoom, 0.05, 5, 1)),
    keys: sanitizeKeys(r.keys),
    keyDur: clamp(r.keyDur, 0.3, 30, 3),
    keyEase: EASES.includes(r.keyEase as Ease) ? (r.keyEase as Ease) : "ease-in-out",
    layers: sanitizeLayers(r.layers),
  };
}

export function sanitizeLayers(raw: unknown): Layer[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: Layer[] = [];
  for (const item of raw.slice(0, MAX_LAYERS)) {
    const o = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const n = Math.round(clamp(o.n, 1, MAX_LAYERS, 0));
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push({
      n,
      label: typeof o.label === "string" ? o.label.slice(0, 30) : `Asset ${n}`,
      x: round(clamp(o.x, -60, 60, 0), 1),
      y: round(clamp(o.y, -60, 60, 0), 1),
      size: round(clamp(o.size, 0.01, 3, 0.3)),
      r: round(clamp(o.r, -360, 360, 0), 0),
      o: round(clamp(o.o, 0, 1, 1)),
      spin: clamp(o.spin, 0, 60, 0),
      front: o.front !== false,
      keys: sanitizeKeys(o.keys),
      keyDur: clamp(o.keyDur, 0.3, 30, 3),
      keyEase: EASES.includes(o.keyEase as Ease) ? (o.keyEase as Ease) : "ease-in-out",
    });
  }
  return out;
}

/**
 * CSS da linha do tempo. Só entram números já limitados por sanitizeKeys,
 * então o texto gerado é sempre seguro. O nome vem de um hash do conteúdo
 * (igual no servidor e no navegador).
 */
export function keyframesCss(keys: Keyframe[]): { name: string; css: string } | null {
  if (keys.length < 2) return null;
  const body = keys
    .map((k) => `${k.t}%{transform:translate(${k.x}%,${k.y}%) scale(${k.s}) rotate(${k.r}deg);opacity:${k.o}}`)
    .join("");
  let h = 5381;
  for (let i = 0; i < body.length; i++) h = ((h << 5) + h + body.charCodeAt(i)) >>> 0;
  const name = `tbk-${h.toString(36)}`;
  return { name, css: `@keyframes ${name}{${body}}` };
}

export function sanitizeMeta(raw: unknown): CreatorMeta {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { media: r.media === "video" ? "video" : "image", anim: sanitizeAnim(r.anim) };
}

/** Só os campos diferentes do padrão (o que vai para o banco). */
export function compactAnim(a: CreatorAnim): Partial<CreatorAnim> {
  const out: Partial<CreatorAnim> = {};
  for (const k of Object.keys(DEFAULT_ANIM) as (keyof CreatorAnim)[]) {
    if (k === "keys") {
      if (a.keys.length >= 2) out.keys = a.keys;
      continue;
    }
    if (k === "layers") {
      if (a.layers.length) out.layers = a.layers.map((l) => ({ ...l, keys: l.keys.length >= 2 ? l.keys : [] }));
      continue;
    }
    if (a[k] !== DEFAULT_ANIM[k]) (out as Record<string, unknown>)[k] = a[k];
  }
  if (!out.keys) {
    delete out.keyDur;
    delete out.keyEase;
  }
  return out;
}

/** Linhas do tempo prontas */
export const KEY_PRESETS: { id: string; label: string; keys: Keyframe[]; dur: number; ease: Ease }[] = [
  {
    id: "quicar",
    label: "Quicar",
    dur: 1.2,
    ease: "ease-in-out",
    keys: [
      { t: 0, x: 0, y: 0, s: 1, r: 0, o: 1 },
      { t: 50, x: 0, y: -8, s: 1.04, r: 0, o: 1 },
      { t: 100, x: 0, y: 0, s: 1, r: 0, o: 1 },
    ],
  },
  {
    id: "balancar",
    label: "Balançar",
    dur: 2,
    ease: "ease-in-out",
    keys: [
      { t: 0, x: 0, y: 0, s: 1, r: -8, o: 1 },
      { t: 50, x: 0, y: 0, s: 1, r: 8, o: 1 },
      { t: 100, x: 0, y: 0, s: 1, r: -8, o: 1 },
    ],
  },
  {
    id: "respirar",
    label: "Respirar",
    dur: 3,
    ease: "ease-in-out",
    keys: [
      { t: 0, x: 0, y: 0, s: 0.96, r: 0, o: 0.85 },
      { t: 50, x: 0, y: 0, s: 1.06, r: 0, o: 1 },
      { t: 100, x: 0, y: 0, s: 0.96, r: 0, o: 0.85 },
    ],
  },
  {
    id: "aparecer",
    label: "Aparecer e sumir",
    dur: 4,
    ease: "ease-in-out",
    keys: [
      { t: 0, x: 0, y: 0, s: 0.8, r: 0, o: 0 },
      { t: 30, x: 0, y: 0, s: 1, r: 0, o: 1 },
      { t: 70, x: 0, y: 0, s: 1, r: 0, o: 1 },
      { t: 100, x: 0, y: 0, s: 0.8, r: 0, o: 0 },
    ],
  },
  {
    id: "volta",
    label: "Volta com pulo",
    dur: 3,
    ease: "ease-in-out",
    keys: [
      { t: 0, x: 0, y: 0, s: 1, r: 0, o: 1 },
      { t: 40, x: 0, y: -6, s: 1.1, r: 180, o: 1 },
      { t: 80, x: 0, y: 0, s: 1, r: 360, o: 1 },
      { t: 100, x: 0, y: 0, s: 1, r: 360, o: 1 },
    ],
  },
];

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
