"use client";

import { useActionState } from "react";
import { updatePasswordAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { FormAlert } from "./form-alert";
import { PasswordField } from "./password-field";

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePasswordAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <FormAlert kind="error">{state.error}</FormAlert>}
      <PasswordField label="Nova senha" name="password" autoComplete="new-password" required error={state.fieldErrors?.password} />
      <PasswordField
        label="Confirmar nova senha"
        name="confirmPassword"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmPassword}
      />
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Salvar nova senha
      </Button>
    </form>
  );
}
