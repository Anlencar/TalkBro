"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const uuid = z.string().uuid();

/** Abre (ou cria) a conversa privada com outro usuário. */
export async function openDmAction(otherUserId: string): Promise<Result<{ conversationId: string }>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
  if (!uuid.safeParse(otherUserId).success || otherUserId === user.id) return { ok: false, error: "Usuário inválido." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_or_create_dm", { p_other: otherUserId });
  if (error || !data) return { ok: false, error: friendlyError(error) };
  revalidatePath("/home");
  return { ok: true, data: { conversationId: data as string } };
}

/** Fecha a conversa da lista (ela volta quando chegar uma nova mensagem). */
export async function closeDmAction(conversationId: string): Promise<Result<null>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "Conversa inválida." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("direct_conversation_members")
    .update({ closed_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
