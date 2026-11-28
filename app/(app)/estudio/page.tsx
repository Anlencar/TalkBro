import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Wand2 } from "lucide-react";
import { StudioGuide } from "@/components/creator/studio-guide";
import { StudioEditor } from "@/components/creator/studio-editor";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { getCurrentUser } from "@/lib/supabase/server";
import { getProfile } from "@/services/queries";

// Página sem nenhum botão apontando para ela: o link é compartilhado direto
export const metadata: Metadata = { title: "Estúdio de criação", robots: { index: false, follow: false } };

export default async function StudioPage() {
  const user = (await getCurrentUser())!;
  const profile = await getProfile(user.id);
  if (!profile) notFound();
  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      header={
        <>
          <Wand2 className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Estúdio de criação</h1>
        </>
      }
    >
      <div className="mx-auto max-w-6xl space-y-8 p-4 md:p-6">
        <StudioGuide />
        <div id="estudio" className="scroll-mt-4">
          <h2 className="mb-1 font-display text-2xl font-extrabold">Mão na massa</h2>
          <p className="mb-4 text-sm text-muted">Tudo o que você mexer aparece na prévia ao lado, do jeitinho que vai ficar no perfil.</p>
          <StudioEditor profile={profile} />
        </div>
      </div>
    </TwoPane>
  );
}
