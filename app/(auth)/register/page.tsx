import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Criar conta" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold">Bora fazer parte?</h1>
      <p className="mb-6 mt-1 text-muted">Crie sua conta e encontre sua galera.</p>
      <RegisterForm />
    </>
  );
}
