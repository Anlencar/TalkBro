import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Settings } from "lucide-react";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { UserSettingsView, type UserSettingsRow } from "@/components/profile/user-settings-view";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { getProfile } from "@/services/queries";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const user = (await getCurrentUser())!;
  const supabase = await createSupabaseServerClient();
  const [profile, { data: settings }] = await Promise.all([
    getProfile(user.id),
    supabase
      .from("user_settings")
      .select("theme, notify_direct_messages, notify_mentions, notify_friend_requests, notify_server_events, browser_notifications, allow_dms_from")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (!profile) notFound();

  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      fill
      header={
        <>
          <Settings className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Configurações</h1>
        </>
      }
    >
      <Suspense>
        <UserSettingsView profile={profile} settings={settings as UserSettingsRow | null} email={user.email ?? ""} />
      </Suspense>
    </TwoPane>
  );
}
