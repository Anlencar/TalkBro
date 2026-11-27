"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState } from "react";
import { resendVerificationAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { FormAlert } from "./form-alert";

export function VerifyEmailPanel({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resendVerificationAction, {});

  return (
    <div className="text-center">
      <Image
        src="/images/branding/talkbro-mascot-head.png"
        alt=""
        width={96}
        height={96}
        className="mx-auto mb-5 rounded-3xl"
      />
      <h1 className="font-display text-3xl font-extrabold">Confirme seu e-mail</h1>
      <p className="mt-2 text-muted">
        Enviamos um link de confirmação para{" "}
        <strong className="text-fg">{email || "o seu e-mail"}</strong>. Clique nele para ativar a conta.
      </p>

      <form action={action} className="mt-6 space-y-3">
        <input type="hidden" name="email" value={email} />
        {state.error && <FormAlert kind="error">{state.error}</FormAlert>}
        {state.ok && state.message && <FormAlert kind="success">{state.message}</FormAlert>}
        <Button type="submit" variant="secondary" className="w-full" loading={pending} disabled={!email}>
          Reenviar e-mail
        </Button>
      </form>

      <Link href="/login" className="mt-4 inline-block text-sm font-semibold text-accent hover:underline">
        Já confirmei — ir para o login
      </Link>
    </div>
  );
}
