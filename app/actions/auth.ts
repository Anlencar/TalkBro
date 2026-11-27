"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { friendlyError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  type FieldErrors,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  safeNextPath,
  zodFieldErrors,
} from "@/lib/validation/auth";

export interface FormState {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: FieldErrors;
  /** Valores (não sensíveis) devolvidos para repopular o formulário após erro */
  values?: Record<string, string>;
}

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

const callbackUrl = (next: string) => `${publicEnv.siteUrl}/auth/callback?next=${encodeURIComponent(next)}`;

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const values = { email: str(formData.get("email")) };
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      redirect(`/verify-email?email=${encodeURIComponent(parsed.data.email)}`);
    }
    return { error: friendlyError(error), values };
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    username: formData.get("username"),
    displayName: formData.get("displayName") ?? "",
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  const values = {
    username: str(formData.get("username")),
    displayName: str(formData.get("displayName")),
    email: str(formData.get("email")),
  };
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };

  const { username, displayName, email, password } = parsed.data;
  const supabase = await createSupabaseServerClient();

  // Checagem amigável antes do cadastro (o banco garante a unicidade de qualquer forma)
  const { data: available, error: rpcError } = await supabase.rpc("is_username_available", { p_username: username });
  if (rpcError) return { error: friendlyError(rpcError), values };
  if (!available) return { fieldErrors: { username: "Este nome de usuário já está em uso." }, values };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username, display_name: displayName || username },
      emailRedirectTo: callbackUrl("/home"),
    },
  });
  if (error) return { error: friendlyError(error), values };

  // Com confirmação de e-mail ativa, o Supabase devolve identities vazio se o e-mail já existe
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { fieldErrors: { email: "Já existe uma conta com este e-mail." }, values };
  }

  if (data.session) redirect("/home"); // confirmação de e-mail desativada no projeto
  redirect(`/verify-email?email=${encodeURIComponent(email)}`);
}

export async function resendVerificationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: callbackUrl("/home") },
  });
  if (error) return { error: friendlyError(error) };
  return { ok: true, message: "E-mail reenviado! Confira sua caixa de entrada e o spam." };
}

export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: callbackUrl("/auth/reset-password"),
  });
  // Não revela se o e-mail existe; só informa erros de limite
  if (error && error.code?.startsWith("over_")) return { error: friendlyError(error) };
  return {
    ok: true,
    message: "Se existir uma conta com este e-mail, você vai receber um link para redefinir a senha.",
  };
}

export async function updatePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "O link de recuperação expirou. Solicite um novo." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: friendlyError(error) };
  redirect("/home?toast=password-updated");
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
