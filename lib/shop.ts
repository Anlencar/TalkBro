/**
 * Catálogo da economia do TalkBro (compartilhado entre servidor e cliente).
 * Preços em BroCoins dos itens e planos são conferidos no banco
 * (shop_items / buy_premium / boost_server) — aqui é só exibição.
 * Os pacotes em reais SÃO a fonte de verdade: o checkout usa estes valores.
 */

import { publicEnv } from "@/lib/env";

export const COIN_NAME = "BroCoins";
export const PREMIUM_NAME = "TalkBro Imperador";

export interface CoinPackage {
  id: string;
  coins: number;
  bonus: number;
  /** Preço em centavos (BRL) */
  priceCents: number;
  highlight?: boolean;
}

export const COIN_PACKAGES: CoinPackage[] = [
  { id: "p100", coins: 100, bonus: 0, priceCents: 490 },
  { id: "p550", coins: 500, bonus: 50, priceCents: 1990 },
  { id: "p1200", coins: 1000, bonus: 200, priceCents: 3990, highlight: true },
  { id: "p2600", coins: 2000, bonus: 600, priceCents: 7490 },
];

export const findPackage = (id: string) => COIN_PACKAGES.find((p) => p.id === id);

export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const formatCoins = (n: number) => n.toLocaleString("pt-BR");

export const PREMIUM_PLANS = [
  { id: "m1", label: "1 mês", days: 30, price: 450 },
  { id: "m3", label: "3 meses", days: 90, price: 1200, note: "economize 11% · cria molduras" },
  { id: "m12", label: "1 ano", days: 365, price: 4200, note: "economize 22% · cria molduras" },
] as const;

export const PREMIUM_PERKS = [
  { title: "Nome colorido", text: "5 estilos de nome em degradê, incluindo um animado." },
  { title: "Itens exclusivos", text: "Coroa Imperial na foto e o efeito Galáxia no perfil." },
  { title: "2 impulsos inclusos", text: "Impulsione até 2 servidores sem gastar BroCoins." },
  { title: "Selo de Imperador", text: "Um selo de coroa no seu perfil e na lista de membros." },
  { title: "Crie e venda molduras", text: "Nos planos de 3 meses e 1 ano: publique molduras na loja e fique com 70% de cada venda." },
];

export const BOOST_PRICE = 300;
/** Link personalizado do servidor: cobrado ao definir ou trocar (remover é grátis). Admin não paga. */
export const VANITY_PRICE = 500;
export const PREMIUM_BOOSTS = 2;

export const BOOST_LEVELS = [
  { level: 0, needed: 0, emojis: 30, audioKbps: 64, perks: ["30 emojis personalizados", "Áudio 64 kbps"] },
  { level: 1, needed: 2, emojis: 60, audioKbps: 96, perks: ["60 emojis personalizados", "Áudio 96 kbps"] },
  {
    level: 2,
    needed: 7,
    emojis: 120,
    audioKbps: 128,
    perks: ["120 emojis personalizados", "Áudio 128 kbps", "Destaque no Descobrir"],
  },
  {
    level: 3,
    needed: 14,
    emojis: 250,
    audioKbps: 256,
    perks: ["250 emojis personalizados", "Áudio 256 kbps", "Destaque no Descobrir", "Selo dourado do servidor"],
  },
] as const;

export function boostLevel(count: number) {
  return count >= 14 ? 3 : count >= 7 ? 2 : count >= 2 ? 1 : 0;
}

export type ShopItemKind = "decoration" | "effect" | "name_style";

/** Visual de cada item (classes em globals.css). */
export const SHOP_VISUALS: Record<string, { kind: ShopItemKind; premium: boolean }> = {
  deco_aura_roxa: { kind: "decoration", premium: false },
  deco_gelo: { kind: "decoration", premium: false },
  deco_coracoes: { kind: "decoration", premium: false },
  deco_arco_iris: { kind: "decoration", premium: false },
  deco_chamas: { kind: "decoration", premium: false },
  deco_coroa: { kind: "decoration", premium: true },
  fx_neve: { kind: "effect", premium: false },
  fx_brilhos: { kind: "effect", premium: false },
  fx_coracoes: { kind: "effect", premium: false },
  fx_aurora: { kind: "effect", premium: false },
  fx_galaxia: { kind: "effect", premium: true },
  name_roxo: { kind: "name_style", premium: true },
  name_por_do_sol: { kind: "name_style", premium: true },
  name_oceano: { kind: "name_style", premium: true },
  name_ouro: { kind: "name_style", premium: true },
  name_neon: { kind: "name_style", premium: true },
};

export const isPremiumActive = (premiumUntil: string | null | undefined, now = Date.now()) =>
  !!premiumUntil && new Date(premiumUntil).getTime() > now;

/**
 * Item equipado que pode aparecer: itens exclusivos do Imperador somem
 * quando a assinatura vence (sem precisar mexer no banco).
 */
/** Moldura criada por assinante (imagem no bucket "frames"). */
export const isCreatorFrame = (id: string | null | undefined): id is string => !!id && /^ugc_[0-9a-f]{32}$/.test(id);
export const frameSrc = (id: string) => `${publicEnv.supabaseUrl}/storage/v1/object/public/frames/${id}`;

/** Parte do criador em cada venda (o resto fica com o TalkBro). Conferido no banco. */
export const CREATOR_SHARE = 0.7;
export const FRAME_PRICE_MIN = 50;
export const FRAME_PRICE_MAX = 5000;

export function visibleItem(id: string | null | undefined, premiumUntil: string | null | undefined): string | null {
  if (!id) return null;
  if (isCreatorFrame(id)) return id;
  const v = SHOP_VISUALS[id];
  if (!v) return null;
  if (v.premium && !isPremiumActive(premiumUntil)) return null;
  return id;
}

export const decorationClass = (id: string | null) => (id ? `tb-deco tb-deco-${id.replace(/^deco_/, "")}` : "");
export const effectClass = (id: string | null) => (id ? `tb-fx tb-fx-${id.replace(/^fx_/, "")}` : "");
export const nameClass = (id: string | null) => (id ? `tb-name tb-name-${id.replace(/^name_/, "")}` : "");

export const TB_COIN_ICON = "/images/branding/brocoin.png";
export const TB_GIFT_ICON = "/images/branding/talkbro-gift.png";
