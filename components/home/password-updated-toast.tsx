"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useToast } from "@/components/ui/toaster";

/** Mostra o aviso de senha alterada vindo de ?toast=password-updated e limpa a URL. */
export function PasswordUpdatedToast() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    if (params.get("toast") === "password-updated") {
      toast.success("Senha atualizada!", "Use a nova senha no próximo login.");
      router.replace("/home");
    }
  }, [params, router, toast]);

  return null;
}
