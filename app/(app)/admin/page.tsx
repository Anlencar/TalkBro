import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AdminView, type AdminStats, type PendingFrame } from "@/components/admin/admin-view";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getIsPlatformAdmin } from "@/services/queries";

export const metadata: Metadata = { title: "Administração" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  // Só a conta de administrador vê esta página; o banco confere de novo em cada função
  if (!(await getIsPlatformAdmin())) notFound();
  const supabase = await createSupabaseServerClient();
  const [stats, pending] = await Promise.all([supabase.rpc("admin_stats"), supabase.rpc("admin_pending_frames")]);

  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      header={
        <>
          <ShieldCheck className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Administração do TalkBro</h1>
        </>
      }
    >
      <AdminView stats={(stats.data ?? {}) as AdminStats} pending={(pending.data ?? []) as PendingFrame[]} />
    </TwoPane>
  );
}
