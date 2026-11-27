import { z } from "zod";

// Mesmas regras do banco (profiles.username check)
export const USERNAME_REGEX = /^[a-zA-Z0-9_.]{3,32}$/;

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Use pelo menos 3 caracteres.")
  .max(32, "Use no máximo 32 caracteres.")
  .regex(USERNAME_REGEX, "Use apenas letras, números, ponto e sublinhado.");

export const emailSchema = z.string().trim().toLowerCase().email("Informe um e-mail válido.").max(254);

// Mesma política configurada no Supabase Auth (minúsculas, maiúsculas e dígitos)
export const passwordSchema = z
  .string()
  .min(8, "A senha precisa ter pelo menos 8 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.")
  .regex(/[a-z]/, "Inclua uma letra minúscula.")
  .regex(/[A-Z]/, "Inclua uma letra maiúscula.")
  .regex(/[0-9]/, "Inclua um número.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe sua senha.").max(72),
});

export const registerSchema = z
  .object({
    username: usernameSchema,
    displayName: z.string().trim().max(48, "Máximo de 48 caracteres.").optional().or(z.literal("")),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não coincidem.",
  });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não coincidem.",
  });

/** Aceita apenas caminhos internos — evita open redirect via ?next= */
export function safeNextPath(next: unknown, fallback = "/home"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

export type FieldErrors = Partial<Record<string, string>>;

export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
