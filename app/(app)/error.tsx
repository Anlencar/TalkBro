"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Detalhes do erro ficam nos logs do servidor; o usuário vê uma mensagem segura.
  return (
    <div className="flex flex-1 items-center justify-center">
      <EmptyState
        title="Ops! Algo deu errado"
        description="Não conseguimos carregar esta tela. Tente novamente em instantes."
        action={<Button onClick={reset}>Tentar de novo</Button>}
      />
    </div>
  );
}
