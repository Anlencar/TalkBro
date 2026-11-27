import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Servidores ICE para o WebRTC. As credenciais TURN ficam só no servidor
 * e são entregues apenas a usuários autenticados.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const iceServers: RTCIceServer[] = [];
  if (publicEnv.stunUrls.length) iceServers.push({ urls: publicEnv.stunUrls });

  const turnUrls = (process.env.TURN_URLS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (turnUrls.length && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    iceServers.push({ urls: turnUrls, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }

  return NextResponse.json(
    { iceServers, hasTurn: iceServers.length > 1 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
