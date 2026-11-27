import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Integração com o Mercado Pago (Checkout Pro: Pix, cartão, boleto).
 *
 * Variáveis de ambiente (configure na Vercel, nunca no código):
 *   MERCADOPAGO_ACCESS_TOKEN    Access Token de PRODUÇÃO (ou de teste) da sua conta
 *   MERCADOPAGO_WEBHOOK_SECRET  (opcional) assinatura secreta dos webhooks
 *
 * Segurança: o webhook NÃO confia no conteúdo recebido. Ele só usa o id do
 * pagamento para buscar o pagamento direto na API do Mercado Pago, com o
 * token da conta, e confere status, moeda e valor antes de creditar.
 */
const API = "https://api.mercadopago.com";

export const isMercadoPagoConfigured = () => !!process.env.MERCADOPAGO_ACCESS_TOKEN;

function token() {
  const t = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!t) throw new Error("MERCADOPAGO_ACCESS_TOKEN não configurado.");
  return t;
}

export async function createPreference(opts: {
  orderId: string;
  title: string;
  priceCents: number;
  payerEmail?: string | null;
  baseUrl: string;
}): Promise<{ id: string; url: string }> {
  const back = (status: string) => `${opts.baseUrl}/shop?tab=wallet&pagamento=${status}`;
  const res = await fetch(`${API}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": opts.orderId,
    },
    body: JSON.stringify({
      items: [
        {
          id: opts.orderId,
          title: opts.title,
          quantity: 1,
          unit_price: opts.priceCents / 100,
          currency_id: "BRL",
        },
      ],
      external_reference: opts.orderId,
      notification_url: `${opts.baseUrl}/api/webhooks/mercadopago`,
      back_urls: { success: back("sucesso"), pending: back("pendente"), failure: back("falha") },
      auto_return: "approved",
      statement_descriptor: "TALKBRO",
      payer: opts.payerEmail ? { email: opts.payerEmail } : undefined,
      expires: true,
      expiration_date_to: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Mercado Pago recusou a criação do pagamento (${res.status}).`);
  const data = (await res.json()) as { id: string; init_point: string };
  return { id: data.id, url: data.init_point };
}

export interface MpPayment {
  id: number;
  status: string; // approved | pending | in_process | rejected | cancelled | refunded | charged_back
  currency_id: string;
  transaction_amount: number;
  external_reference: string | null;
}

export async function getPayment(id: string): Promise<MpPayment | null> {
  if (!/^\d{1,20}$/.test(id)) return null;
  const res = await fetch(`${API}/v1/payments/${id}`, {
    headers: { Authorization: `Bearer ${token()}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return (await res.json()) as MpPayment;
}

/**
 * Confere a assinatura x-signature do webhook (quando o segredo estiver
 * configurado). Formato: "ts=...,v1=..." sobre "id:{dataId};request-id:{reqId};ts:{ts};"
 */
export function verifyWebhookSignature(headers: Headers, dataId: string): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) return true;
  const sig = headers.get("x-signature") ?? "";
  const reqId = headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(
    sig.split(",").map((p) => {
      const [k, ...v] = p.trim().split("=");
      return [k, v.join("=")];
    }),
  ) as Record<string, string>;
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${reqId};ts:${parts.ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
