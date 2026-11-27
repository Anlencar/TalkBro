import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold">Esqueceu a senha?</h1>
      <p className="mb-6 mt-1 text-muted">Sem problema. Enviamos um link para você criar uma nova.</p>
      <ForgotPasswordForm />
    </>
  );
}
