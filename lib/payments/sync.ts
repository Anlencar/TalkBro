import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPayment, isMercadoPagoConfigured } from "./mercadopago";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SyncResult = "credited" | "reversed" | "cancelled" | "pending" | "ignored";

/**
 * Busca o pagamento no Mercado Pago e aplica no pedido (idempotente).
 * Usado pelo webhook e quando o usuário volta do checkout.
 */
export async function syncMercadoPagoPayment(paymentId: string): Promise<SyncResult> {
  if (!isMercadoPagoConfigured()) return "ignored";
  const p = await getPayment(paymentId);
  if (!p || !p.external_reference || !UUID.test(p.external_reference)) return "ignored";

  const admin = createSupabaseAdminClient();
  const orderId = p.external_reference;

  if (p.status === "approved") {
    if (p.currency_id !== "BRL") return "ignored";
    const { error } = await admin.rpc("credit_coin_order", {
      p_order: orderId,
      p_payment_id: String(p.id),
      p_amount_cents: Math.round(p.transaction_amount * 100),
    });
    if (error) throw new Error(`Falha ao creditar pedido ${orderId}: ${error.message}`);
    return "credited";
  }
  if (p.status === "refunded" || p.status === "charged_back") {
    const { error } = await admin.rpc("reverse_coin_order", { p_order: orderId });
    if (error) throw new Error(`Falha ao estornar pedido ${orderId}: ${error.message}`);
    return "reversed";
  }
  if (p.status === "rejected" || p.status === "cancelled") {
    await admin.from("coin_orders").update({ status: "cancelled" }).eq("id", orderId).eq("status", "pending");
    return "cancelled";
  }
  return "pending";
}
