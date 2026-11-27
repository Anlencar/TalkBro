"use server";

import { revalidatePath } from "next/cache";
import { friendlyError } from "@/lib/errors";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { createInviteSchema, createServerSchema, parseInviteCode } from "@/lib/validation/servers";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export async function createServerAction(input: { name: string; isPublic: boolean }): Promise<Result<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  const parsed = createServerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createSupabaseServerClient();
  const id = crypto.randomUUID();
  // owner_id também é imposto pelo trigger (auth.uid()), não confiamos no cliente
  const { error } = await supabase
    .from("servers")
    .insert({ id, name: parsed.data.name, is_public: parsed.data.isPublic, owner_id: user.id });
  if (error) return { ok: false, error: friendlyError(error) };

  revalidatePath("/", "layout");
  return { ok: true, data: { id } };
}

export async function joinServerWithInviteAction(rawCode: string): Promise<Result<{ serverId: string }>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  const code = parseInviteCode(rawCode);
  if (!code) return { ok: false, error: "Código de convite inválido." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("join_server_with_invite", { p_code: code });
  if (error) return { ok: false, error: friendlyError(error) };

  revalidatePath("/", "layout");
  return { ok: true, data: { serverId: data as string } };
}

export async function createInviteAction(input: {
  serverId: string;
  expiresInHours: number;
  maxUses: number;
}): Promise<Result<{ code: string }>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  const parsed = createInviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Opções de convite inválidas." };

  const { serverId, expiresInHours, maxUses } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("invitations")
    .insert({
      server_id: serverId,
      inviter_id: user.id,
      expires_at: expiresInHours ? new Date(Date.now() + expiresInHours * 3_600_000).toISOString() : null,
      max_uses: maxUses || null,
    })
    .select("code")
    .single();
  if (error || !data) return { ok: false, error: friendlyError(error) };
  return { ok: true, data: { code: data.code as string } };
}

export async function leaveServerAction(serverId: string): Promise<Result<null>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  const supabase = await createSupabaseServerClient();
  const { error, count } = await supabase
    .from("server_members")
    .delete({ count: "exact" })
    .eq("server_id", serverId)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "O dono não pode sair do próprio servidor." };

  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
