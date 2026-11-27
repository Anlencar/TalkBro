import { NextResponse } from "next/server";
import { z } from "zod";
import { createPreference, isMercadoPagoConfigured } from "@/lib/payments/mercadopago";
import { findPackage } from "@/lib/shop";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const body = z.object({ packageId: z.string().max(20) });

/** Cria o pedido e devolve o link do checkout do Mercado Pago. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta para comprar." }, { status: 401 });
  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({ error: "Os pagamentos ainda não foram ativados no TalkBro." }, { status: 503 });
  }

  const parsed = body.safeParse(await req.json().catch(() => null));
  const pkg = parsed.success ? findPackage(parsed.data.packageId) : undefined;
  if (!pkg) return NextResponse.json({ error: "Pacote inválido." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  // Evita spam de pedidos abertos
  const { count } = await admin
    .from("coin_orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("status", "pending")
    .gt("created_at", new Date(Date.now() - 3600 * 1000).toISOString());
  if ((count ?? 0) >= 10) {
    return NextResponse.json({ error: "Muitos pedidos em aberto. Tente novamente mais tarde." }, { status: 429 });
  }

  const coins = pkg.coins + pkg.bonus;
  const { data: order, error } = await admin
    .from("coin_orders")
    .insert({ user_id: user.id, package_id: pkg.id, coins, amount_cents: pkg.priceCents })
    .select("id")
    .single();
  if (error || !order) return NextResponse.json({ error: "Não foi possível criar o pedido." }, { status: 500 });

  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  const baseUrl = site && !site.includes("localhost") ? site : new URL(req.url).origin;

  try {
    const pref = await createPreference({
      orderId: order.id as string,
      title: `${coins} BroCoins · TalkBro`,
      priceCents: pkg.priceCents,
      payerEmail: user.email,
      baseUrl,
    });
    return NextResponse.json({ url: pref.url });
  } catch {
    await admin.from("coin_orders").update({ status: "cancelled" }).eq("id", order.id);
    return NextResponse.json({ error: "O Mercado Pago não respondeu. Tente novamente." }, { status: 502 });
  }
}
