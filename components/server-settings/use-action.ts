"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";

type MaybeError = { code?: string | null; message?: string | null } | null | undefined;

/**
 * Executa uma alteração (normalmente uma chamada Supabase), mostra o
 * resultado em um toast e atualiza os dados do servidor na tela.
 */
export function useAction() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async (key: string, fn: () => Promise<{ error?: MaybeError } | void>, success?: string) => {
      setBusy(key);
      try {
        const res = await fn();
        const error = res && "error" in res ? res.error : null;
        if (error) {
          toast.error("Não deu certo", friendlyError(error));
          return false;
        }
        if (success) toast.success(success);
        router.refresh();
        return true;
      } catch (e) {
        toast.error("Não deu certo", e instanceof Error ? e.message : "Tente novamente.");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [router, toast],
  );

  return { run, busy };
}
