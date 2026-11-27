import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Home, Users } from "lucide-react";
import { HomeActions } from "@/components/home/home-actions";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { PasswordUpdatedToast } from "@/components/home/password-updated-toast";
import { TwoPane } from "@/components/layout/two-pane";
import { EmptyState } from "@/components/ui/empty-state";
import { getCurrentUser } from "@/lib/supabase/server";
import { initials } from "@/lib/utils";
import { getMyServers, getProfile } from "@/services/queries";

export const metadata: Metadata = { title: "Início" };

export default async function HomePage() {
  const user = (await getCurrentUser())!;
  const [profile, servers] = await Promise.all([getProfile(user.id), getMyServers(user.id)]);
  const name = profile?.display_name || profile?.username || "bro";

  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      header={
        <>
          <Home className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Início</h1>
        </>
      }
    >
      <Suspense>
        <PasswordUpdatedToast />
      </Suspense>

      {servers.length === 0 ? (
        <EmptyState
          art="mascot"
          className="min-h-full"
          title={`Bem-vindo ao TalkBro, ${name}!`}
          description="Você ainda não está em nenhum servidor. Crie o seu para reunir a galera ou entre em um com um convite."
          action={<HomeActions />}
        />
      ) : (
        <div className="mx-auto max-w-4xl p-5 sm:p-8 animate-fade-in">
          <h2 className="font-display text-3xl font-extrabold">E aí, {name}! 👋</h2>
          <p className="mt-1 text-muted">Seus servidores</p>

          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {servers.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/servers/${s.id}`}
                  className="group block overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-glow"
                >
                  <div className="relative h-20 bg-gradient-to-br from-accent/60 to-accent-strong/20">
                    {s.banner_url && (
                      <Image src={s.banner_url} alt="" fill className="object-cover" unoptimized />
                    )}
                  </div>
                  <div className="flex items-center gap-3 p-4">
                    <span className="-mt-10 flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-surface bg-surface-2 font-bold">
                      {s.icon_url ? (
                        <Image src={s.icon_url} alt="" width={56} height={56} className="h-full w-full object-cover" unoptimized />
                      ) : (
                        initials(s.name)
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-fg">{s.name}</p>
                      <p className="flex items-center gap-1 text-xs text-muted">
                        <Users className="h-3.5 w-3.5" /> {s.member_count} {s.member_count === 1 ? "membro" : "membros"}
                      </p>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <HomeActions />
          </div>
        </div>
      )}
    </TwoPane>
  );
}
