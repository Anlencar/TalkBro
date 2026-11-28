import "server-only";

import { cache } from "react";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";

const FRIEND_PROFILE =
  "id, username, display_name, avatar_url, presence, custom_status, banner_url, bio, accent_color, pronouns, avatar_decoration, profile_effect, name_style, premium_until, decoration_meta, effect_meta, public_id, is_bot, bio_color, bio_color2";

export interface FriendProfile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  presence: string;
  custom_status: string | null;
  banner_url: string | null;
  bio: string | null;
  accent_color: string | null;
  pronouns: string | null;
  avatar_decoration: string | null;
  profile_effect: string | null;
  name_style: string | null;
  premium_until: string | null;
  decoration_meta: unknown;
  effect_meta: unknown;
  public_id?: number | string | null;
  is_bot?: boolean;
  bio_color?: string | null;
  bio_color2?: string | null;
}

export interface FriendRequest {
  id: string;
  created_at: string;
  incoming: boolean;
  other: FriendProfile;
}

/** Amigos e pedidos pendentes do usuário logado (RLS: só os envolvidos). */
export const getFriendsData = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return { friends: [] as FriendProfile[], requests: [] as FriendRequest[], blocked: [] as FriendProfile[] };
  const supabase = await createSupabaseServerClient();

  const [f, r, bl] = await Promise.all([
    supabase
      .from("friendships")
      .select(`user_a, user_b, a:profiles!friendships_user_a_fkey(${FRIEND_PROFILE}), b:profiles!friendships_user_b_fkey(${FRIEND_PROFILE})`),
    supabase
      .from("friendship_requests")
      .select(
        `id, created_at, sender_id, receiver_id, sender:profiles!friendship_requests_sender_id_fkey(${FRIEND_PROFILE}), receiver:profiles!friendship_requests_receiver_id_fkey(${FRIEND_PROFILE})`,
      )
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase
      .from("user_blocks")
      .select(`created_at, blocked:profiles!user_blocks_blocked_id_fkey(${FRIEND_PROFILE})`)
      .eq("blocker_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  type FRow = { user_a: string; a: FriendProfile | null; b: FriendProfile | null };
  type RRow = { id: string; created_at: string; sender_id: string; sender: FriendProfile | null; receiver: FriendProfile | null };

  const friends = ((f.data ?? []) as unknown as FRow[])
    .map((row) => (row.user_a === user.id ? row.b : row.a))
    .filter((p): p is FriendProfile => !!p)
    .sort((x, y) => (x.display_name || x.username).localeCompare(y.display_name || y.username, "pt-BR"));

  const requests = ((r.data ?? []) as unknown as RRow[])
    .map((row) => {
      const incoming = row.sender_id !== user.id;
      const other = incoming ? row.sender : row.receiver;
      return other ? { id: row.id, created_at: row.created_at, incoming, other } : null;
    })
    .filter((x): x is FriendRequest => !!x);

  const blocked = ((bl.data ?? []) as unknown as { blocked: FriendProfile | null }[])
    .map((row) => row.blocked)
    .filter((p): p is FriendProfile => !!p);

  return { friends, requests, blocked };
});

export const getPendingFriendCount = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return 0;
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from("friendship_requests")
    .select("id", { count: "exact", head: true })
    .eq("receiver_id", user.id)
    .eq("status", "pending");
  return count ?? 0;
});
