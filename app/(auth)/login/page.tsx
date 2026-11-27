import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { safeNextPath } from "@/lib/validation/auth";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold">E aí, bro! 👋</h1>
      <p className="mb-6 mt-1 text-muted">Que bom te ver de novo. Entre para continuar.</p>
      <LoginForm next={safeNextPath(next)} linkError={error} />
    </>
  );
}
