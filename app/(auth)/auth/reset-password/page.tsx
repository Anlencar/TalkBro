import type { Metadata } from "next";
import Link from "next/link";
import { FormAlert } from "@/components/auth/form-alert";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Nova senha" };

export default async function ResetPasswordPage() {
  const user = await getCurrentUser();

  return (
    <>
      <h1 className="font-display text-3xl font-extrabold">Criar nova senha</h1>
      {user ? (
        <>
          <p className="mb-6 mt-1 text-muted">Escolha uma senha forte para a conta {user.email}.</p>
          <ResetPasswordForm />
        </>
      ) : (
        <div className="mt-6 space-y-4">
          <FormAlert kind="error">O link de recuperação é inválido ou expirou.</FormAlert>
          <Link href="/forgot-password" className="block text-center text-sm font-semibold text-accent hover:underline">
            Solicitar um novo link
          </Link>
        </div>
      )}
    </>
  );
}
