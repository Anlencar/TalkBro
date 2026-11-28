import "server-only";

import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";

export interface ShopItem {
  id: string;
  kind: "decoration" | "effect" | "name_style";
  name: string;
  description: string;
  price: number;
  premium_only: boolean;
  sort: number;
  creator_id: string | null;
  creator: { username: string; display_name: string | null } | null;
  media_type?: "image" | "video";
  anim?: Record<string, unknown> | null;
}

export interface MyFrame {
  id: string;
  kind: "decoration" | "effect";
  media_type: "image" | "video";
  anim: Record<string, unknown> | null;
  name: string;
  description: string;
  price: number;
  status: "pending" | "approved" | "rejected";
  reject_reason: string | null;
  active: boolean;
  sales: number;
  earned: number;
  created_at: string;
}

export interface CoinTx {
  id: string;
  amount: number;
  balance_after: number;
  kind: string;
  description: string;
  created_at: string;
}

export interface MyBoost {
  id: string;
  source: "premium" | "coins" | "admin";
  expires_at: string;
  server: { id: string; name: string; icon_url: string | null } | null;
}

/** Tudo que a Loja precisa. Cria a carteira (zerada) se ainda não existir. */
export async function getShopData() {
  const user = (await getCurrentUser())!;
  const supabase = await createSupabaseServerClient();
  const wallet = await supabase.rpc("ensure_wallet");
  const [items, owned, txs, boosts, creator, frames] = await Promise.all([
    supabase
      .from("shop_items")
      .select(
        "id, kind, name, description, price, premium_only, sort, creator_id, media_type, anim, creator:profiles!shop_items_creator_id_fkey(username, display_name)",
      )
      .eq("active", true)
      .eq("status", "approved")
      .order("sort")
      .order("created_at", { ascending: false }),
    supabase.from("user_items").select("item_id").eq("user_id", user.id),
    supabase
      .from("coin_transactions")
      .select("id, amount, balance_after, kind, description, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("server_boosts")
      .select("id, source, expires_at, server:servers(id, name, icon_url)")
      .eq("user_id", user.id)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    supabase.rpc("is_creator"),
    supabase.rpc("my_frames"),
  ]);

  return {
    balance: typeof wallet.data === "number" ? wallet.data : Number(wallet.data ?? 0),
    items: (items.data ?? []) as unknown as ShopItem[],
    isCreator: creator.data === true,
    myFrames: ((frames.data ?? []) as MyFrame[]).map((f) => ({ ...f, sales: Number(f.sales), earned: Number(f.earned) })),
    owned: ((owned.data ?? []) as { item_id: string }[]).map((o) => o.item_id),
    transactions: (txs.data ?? []) as CoinTx[],
    boosts: (boosts.data ?? []) as unknown as MyBoost[],
  };
}
