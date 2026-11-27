import type { Metadata } from "next";
import { Users } from "lucide-react";
import { FriendsView } from "@/components/friends/friends-view";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { getFriendsData } from "@/services/social-queries";

export const metadata: Metadata = { title: "Amigos" };

export default async function FriendsPage() {
  const { friends, requests } = await getFriendsData();
  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      header={
        <>
          <Users className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Amigos</h1>
        </>
      }
    >
      <FriendsView friends={friends} requests={requests} />
    </TwoPane>
  );
}
