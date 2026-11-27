import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getCurrentUser } from "@/lib/supabase/server";
import { getMyServers, getProfile } from "@/services/queries";

// Área autenticada: o middleware já redireciona, mas verificamos de novo no servidor.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, servers] = await Promise.all([getProfile(user.id), getMyServers(user.id)]);

  if (!profile) {
    // Conta criada antes das migrations (sem perfil). Não redirecionamos para
    // /login para evitar loop com o middleware; oferecemos sair da conta.
    return (
      <main className="flex min-h-dvh flex-1 items-center justify-center">
        <EmptyState
          title="Perfil não encontrado"
          description="Sua conta existe, mas o perfil não foi criado. Saia e cadastre-se novamente ou contate o suporte."
          action={
            <form action={signOutAction}>
              <Button type="submit">Sair da conta</Button>
            </form>
          }
        />
      </main>
    );
  }

  return (
    <AppShell profile={profile} servers={servers}>
      {children}
    </AppShell>
  );
}
