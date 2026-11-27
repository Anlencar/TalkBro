import { z } from "zod";

export const createServerSchema = z.object({
  name: z.string().trim().min(2, "Use pelo menos 2 caracteres.").max(100, "Máximo de 100 caracteres."),
  isPublic: z.boolean().default(false),
});

export const createInviteSchema = z.object({
  serverId: z.string().uuid(),
  // horas até expirar (0 = nunca)
  expiresInHours: z.union([z.literal(0), z.literal(1), z.literal(24), z.literal(168), z.literal(720)]),
  maxUses: z.union([z.literal(0), z.literal(1), z.literal(5), z.literal(10), z.literal(25), z.literal(100)]),
});

/** Aceita "abc123", "talkbro.app/invite/abc123" ou a URL completa */
export function parseInviteCode(input: string): string | null {
  const trimmed = input.trim();
  const match = trimmed.match(/(?:\/invite\/)?([A-Za-z0-9]{4,32})\/?$/);
  return match?.[1] ?? null;
}
