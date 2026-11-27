"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordResetAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "./form-alert";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordResetAction, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <FormAlert kind="error">{state.error}</FormAlert>}
      {state.ok && state.message && <FormAlert kind="success">{state.message}</FormAlert>}
      <Field label="E-mail" name="email" type="email" autoComplete="email" required error={state.fieldErrors?.email} />
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Enviar link de recuperação
      </Button>
      <p className="text-center text-sm text-muted">
        Lembrou?{" "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Voltar para o login
        </Link>
      </p>
    </form>
  );
}
