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
  source: "premium" | "coins";
  expires_at: string;
  server: { id: string; name: string; icon_url: string | null } | null;
}

/** Tudo que a Loja precisa. Cria a carteira (com bônus de boas-vindas) se ainda não existir. */
export async function getShopData() {
  const user = (await getCurrentUser())!;
  const supabase = await createSupabaseServerClient();
  // Primeiro garante a carteira (e o bônus), para o extrato já vir completo
  const wallet = await supabase.rpc("ensure_wallet");
  const [items, owned, txs, boosts] = await Promise.all([
    supabase.from("shop_items").select("id, kind, name, description, price, premium_only, sort").eq("active", true).order("sort"),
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
  ]);

  return {
    balance: typeof wallet.data === "number" ? wallet.data : Number(wallet.data ?? 0),
    items: (items.data ?? []) as ShopItem[],
    owned: ((owned.data ?? []) as { item_id: string }[]).map((o) => o.item_id),
    transactions: (txs.data ?? []) as CoinTx[],
    boosts: (boosts.data ?? []) as unknown as MyBoost[],
  };
}
