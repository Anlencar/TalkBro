import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/payments/mercadopago";
import { syncMercadoPagoPayment } from "@/lib/payments/sync";

export const dynamic = "force-dynamic";

/**
 * Notificações do Mercado Pago. Formatos aceitos:
 *   corpo  { type: "payment", data: { id } }
 *   query  ?type=payment&data.id=123  ou  ?topic=payment&id=123
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const body = (await req.json().catch(() => null)) as { type?: string; action?: string; data?: { id?: string | number } } | null;

  const type = body?.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const id = String(body?.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "");

  if (type !== "payment" || !id) return NextResponse.json({ ok: true, ignored: true });
  if (!verifyWebhookSignature(req.headers, url.searchParams.get("data.id") ?? id)) {
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  }

  try {
    const result = await syncMercadoPagoPayment(id);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    console.error("[mercadopago] webhook", e);
    // 500 faz o Mercado Pago tentar de novo depois
    return NextResponse.json({ error: "falha ao processar" }, { status: 500 });
  }
}

export function GET() {
  return NextResponse.json({ ok: true });
}
