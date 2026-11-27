import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-bg">
      <EmptyState
        title="Nada por aqui, bro"
        description="A página que você procura não existe ou você não tem acesso a ela."
        action={
          <Link href="/home" className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-strong">
            Voltar para o início
          </Link>
        }
      />
    </main>
  );
}
