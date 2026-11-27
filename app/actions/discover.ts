"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";

export async function joinPublicServerAction(serverId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
  if (!z.string().uuid().safeParse(serverId).success) return { ok: false, error: "Servidor inválido." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("join_public_server", { p_server: serverId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
