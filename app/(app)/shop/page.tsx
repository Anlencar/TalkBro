import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Store } from "lucide-react";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { TwoPane } from "@/components/layout/two-pane";
import { ShopView } from "@/components/shop/shop-view";
import { isMercadoPagoConfigured } from "@/lib/payments/mercadopago";
import { syncMercadoPagoPayment } from "@/lib/payments/sync";
import { getCurrentUser } from "@/lib/supabase/server";
import { getShopData } from "@/services/shop-queries";
import { getIsPlatformAdmin, getProfile } from "@/services/queries";

export const metadata: Metadata = { title: "Loja" };
export const dynamic = "force-dynamic";

type Search = Promise<{ tab?: string; pagamento?: string; payment_id?: string; collection_id?: string }>;

export default async function ShopPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const user = (await getCurrentUser())!;

  // Voltou do checkout: confirma na hora (o webhook também confirma)
  const paymentId = sp.payment_id ?? sp.collection_id;
  if (paymentId && /^\d{1,20}$/.test(paymentId)) {
    await syncMercadoPagoPayment(paymentId).catch(() => undefined);
  }

  const [profile, data, isAdmin] = await Promise.all([getProfile(user.id), getShopData(), getIsPlatformAdmin()]);
  if (!profile) notFound();
  const tab = sp.tab === "premium" || sp.tab === "wallet" || sp.tab === "create" ? sp.tab : "store";

  return (
    <TwoPane
      sidebar={<HomeSidebar />}
      header={
        <>
          <Store className="h-5 w-5 text-faint" aria-hidden />
          <h1 className="truncate font-semibold">Loja</h1>
        </>
      }
    >
      <ShopView
        key={`${tab}-${sp.pagamento ?? ""}`}
        initialTab={tab}
        paymentStatus={sp.pagamento ?? null}
        paymentsEnabled={isMercadoPagoConfigured()}
        isAdmin={isAdmin}
        profile={profile}
        {...data}
      />
    </TwoPane>
  );
}
