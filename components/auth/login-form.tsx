"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signInAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "./form-alert";
import { PasswordField } from "./password-field";

const LINK_ERRORS: Record<string, string> = {
  link_invalid: "Link inválido ou já utilizado. Solicite um novo.",
  otp_expired: "O link expirou. Solicite um novo.",
  access_denied: "Acesso negado. O link pode ter expirado.",
};

export function LoginForm({ next, linkError }: { next?: string; linkError?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signInAction, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next ?? "/home"} />
      {linkError && <FormAlert kind="error">{LINK_ERRORS[linkError] ?? LINK_ERRORS.link_invalid}</FormAlert>}
      {state.error && <FormAlert kind="error">{state.error}</FormAlert>}

      <Field
        label="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.values?.email}
        key={`email-${state.values?.email ?? ""}`}
        error={state.fieldErrors?.email}
      />
      <PasswordField
        label="Senha"
        name="password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.password}
      />

      <div className="-mt-1 text-right">
        <Link href="/forgot-password" className="text-sm font-medium text-accent hover:underline">
          Esqueceu a senha?
        </Link>
      </div>

      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Entrar
      </Button>

      <p className="text-center text-sm text-muted">
        Precisa de uma conta?{" "}
        <Link href="/register" className="font-semibold text-accent hover:underline">
          Cadastre-se
        </Link>
      </p>
    </form>
  );
}
