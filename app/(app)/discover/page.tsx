import type { Metadata } from "next";
import { Compass, Rocket, Search, Users } from "lucide-react";
import { JoinButton } from "@/components/discover/join-button";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { EmptyState } from "@/components/ui/empty-state";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { boostLevel } from "@/lib/shop";
import { initials } from "@/lib/utils";
import { getMyServers } from "@/services/queries";

export const metadata: Metadata = { title: "Descobrir comunidades" };

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const query = (typeof q === "string" ? q : "").trim().slice(0, 80);
  const user = (await getCurrentUser())!;
  const supabase = await createSupabaseServerClient();

  // Busca por texto simples no banco (sem padrões); impulsionados aparecem primeiro
  const [{ data }, mine] = await Promise.all([
    supabase.rpc("discover_servers", { p_query: query || null }),
    getMyServers(user.id),
  ]);
  const mineIds = new Set(mine.map((s) => s.id));
  const servers = (data ?? []) as {
    id: string;
    name: string;
    description: string | null;
    icon_url: string | null;
    banner_url: string | null;
    member_count: number;
    boost_count: number;
  }[];

  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      header={
        <>
          <Compass className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Descobrir</h1>
        </>
      }
    >
      <div className="mx-auto max-w-5xl p-5 sm:p-8">
        <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-accent via-accent-strong to-[#3b1d8f] p-8 text-white shadow-glow">
          <h2 className="font-display text-3xl font-extrabold sm:text-4xl">Encontre sua galera</h2>
          <p className="mt-1 max-w-md text-white/80">Comunidades abertas do TalkBro. Entre, converse e faça amigos.</p>
          <form className="mt-5 flex max-w-md items-center gap-2 rounded-2xl bg-white/15 px-3 backdrop-blur" role="search">
            <Search className="h-4 w-4 text-white/80" />
            <input
              name="q"
              defaultValue={query}
              placeholder="Buscar comunidades"
              className="h-12 flex-1 bg-transparent text-white placeholder:text-white/60 outline-none"
            />
          </form>
        </div>

        {servers.length === 0 ? (
          <EmptyState
            title={query ? "Nada encontrado" : "Nenhuma comunidade ainda"}
            description={
              query
                ? "Tente outro termo de busca."
                : "Transforme seu servidor em comunidade em Configurações do servidor → Visão geral."
            }
          />
        ) : (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {servers.map((s) => (
              <li key={s.id} className="flex flex-col overflow-hidden rounded-3xl border border-line bg-surface transition hover:-translate-y-0.5 hover:border-accent/50">
                <div className="relative h-24 bg-gradient-to-br from-accent/60 to-accent-strong/10">
                  {/* eslint-disable-next-line @next/next/no-img-element -- banner pode ser GIF */}
                  {s.banner_url && <img src={s.banner_url} alt="" className="h-full w-full object-cover" />}
                  {boostLevel(s.boost_count) > 0 && (
                    <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-fuchsia-300 backdrop-blur">
                      <Rocket className="h-3 w-3" /> Nível {boostLevel(s.boost_count)}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col px-4 pb-4">
                  <span className="-mt-8 flex h-16 w-16 items-center justify-center overflow-hidden rounded-[22px] border-4 border-surface bg-surface-2 font-bold">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {s.icon_url ? <img src={s.icon_url} alt="" className="h-full w-full object-cover" /> : initials(s.name)}
                  </span>
                  <p className="mt-2 truncate font-display text-lg font-bold">{s.name}</p>
                  <p className="line-clamp-2 flex-1 text-sm text-muted">{s.description || "Sem descrição."}</p>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-xs text-muted">
                      <Users className="h-3.5 w-3.5" /> {s.member_count} {s.member_count === 1 ? "membro" : "membros"}
                    </span>
                    <JoinButton serverId={s.id} isMember={mineIds.has(s.id)} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </TwoPane>
  );
}
