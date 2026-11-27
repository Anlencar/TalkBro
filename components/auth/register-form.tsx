"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUpAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "./form-alert";
import { PasswordField } from "./password-field";

export function RegisterForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signUpAction, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <FormAlert kind="error">{state.error}</FormAlert>}

      <Field label="E-mail" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={e.email} />
      <Field
        label="Nome de usuário"
        name="username"
        autoComplete="username"
        required
        minLength={3}
        maxLength={32}
        defaultValue={v.username}
        error={e.username}
        hint="3–32 caracteres: letras, números, ponto e sublinhado. Único na plataforma."
      />
      <Field
        label="Nome de exibição"
        name="displayName"
        autoComplete="nickname"
        maxLength={48}
        defaultValue={v.displayName}
        error={e.displayName}
        hint="Como os outros vão te ver. Pode mudar depois."
      />
      <PasswordField
        label="Senha"
        name="password"
        autoComplete="new-password"
        required
        error={e.password}
        hint="Mínimo de 8 caracteres, com maiúscula, minúscula e número."
      />
      <PasswordField
        label="Confirmar senha"
        name="confirmPassword"
        autoComplete="new-password"
        required
        error={e.confirmPassword}
      />

      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Criar conta
      </Button>

      <p className="text-center text-xs text-faint">
        Ao criar a conta você concorda em seguir as regras da comunidade TalkBro.
      </p>
      <p className="text-center text-sm text-muted">
        Já tem uma conta?{" "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Entrar
        </Link>
      </p>
    </form>
  );
}
