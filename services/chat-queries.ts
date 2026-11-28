import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ATTACHMENT_COLUMNS,
  MESSAGE_COLUMNS_CHANNEL,
  MESSAGE_COLUMNS_DM,
  PAGE_SIZE,
  type ChatAttachment,
  type ChatInitialData,
  type ChatMessage,
  type ChatProfile,
  type ChatReaction,
} from "@/types/chat";

/** Últimas mensagens do canal + anexos, reações e ponto de leitura. */
export async function getChannelChatData(channelId: string, userId: string): Promise<ChatInitialData> {
  const supabase = await createSupabaseServerClient();
  const [{ data: rows }, { data: read }] = await Promise.all([
    supabase
      .from("messages")
      .select(MESSAGE_COLUMNS_CHANNEL)
      .eq("channel_id", channelId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(PAGE_SIZE),
    supabase.from("channel_read_states").select("last_read_at").eq("channel_id", channelId).eq("user_id", userId).maybeSingle(),
  ]);

  const messages = ((rows ?? []) as unknown as ChatMessage[]).reverse();
  const ids = messages.map((m) => m.id);
  const [att, rea] = ids.length
    ? await Promise.all([
        supabase.from("message_attachments").select(ATTACHMENT_COLUMNS).in("message_id", ids),
        supabase.from("message_reactions").select("message_id, user_id, emoji").in("message_id", ids),
      ])
    : [{ data: [] }, { data: [] }];

  return {
    messages,
    attachments: (att.data ?? []) as unknown as ChatAttachment[],
    reactions: (rea.data ?? []) as unknown as ChatReaction[],
    hasMore: messages.length === PAGE_SIZE,
    lastReadAt: (read as { last_read_at?: string } | null)?.last_read_at ?? null,
  };
}

/** Últimas mensagens da DM + anexos e ponto de leitura. */
export async function getDmChatData(conversationId: string, userId: string): Promise<ChatInitialData> {
  const supabase = await createSupabaseServerClient();
  const [{ data: rows }, { data: member }] = await Promise.all([
    supabase
      .from("direct_messages")
      .select(MESSAGE_COLUMNS_DM)
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(PAGE_SIZE),
    supabase
      .from("direct_conversation_members")
      .select("last_read_at")
      .eq("conversation_id", conversationId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  const messages = ((rows ?? []) as unknown as ChatMessage[]).reverse();
  const ids = messages.map((m) => m.id);
  const att = ids.length
    ? await supabase.from("direct_message_attachments").select(ATTACHMENT_COLUMNS).in("message_id", ids)
    : { data: [] };

  return {
    messages,
    attachments: (att.data ?? []) as unknown as ChatAttachment[],
    reactions: [],
    hasMore: messages.length === PAGE_SIZE,
    lastReadAt: (member as { last_read_at?: string } | null)?.last_read_at ?? null,
  };
}

export interface DmListItem {
  conversation_id: string;
  other: ChatProfile & { presence?: string };
  last_message_at: string | null;
  unread_count: number;
}

/** Conversas privadas do usuário com o outro participante e não lidas. */
export async function getDmList(): Promise<DmListItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("dm_conversations_overview", { p_include_archived: false });
  const rows = (data ?? []) as { conversation_id: string; other_user_id: string | null; last_message_at: string | null; unread_count: number }[];
  const otherIds = [...new Set(rows.map((r) => r.other_user_id).filter((x): x is string => !!x))];
  if (!otherIds.length) return [];
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, presence")
    .in("id", otherIds);
  const byId = new Map(((profiles ?? []) as (ChatProfile & { presence?: string })[]).map((p) => [p.id, p]));
  return rows
    .filter((r) => r.other_user_id && byId.has(r.other_user_id))
    .map((r) => ({
      conversation_id: r.conversation_id,
      other: byId.get(r.other_user_id!)!,
      last_message_at: r.last_message_at,
      unread_count: r.unread_count,
    }));
}

/** Outro participante da DM (null se a conversa não existe ou o usuário não participa). */
export async function getDmPeer(conversationId: string, userId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("direct_conversation_members")
    .select(
      "user_id, profile:profiles(id, username, display_name, avatar_url, presence, custom_status, avatar_decoration, decoration_meta, name_style, premium_until, is_bot)",
    )
    .eq("conversation_id", conversationId);
  const rows = (data ?? []) as unknown as { user_id: string; profile: ChatProfile & { presence: string; custom_status: string | null } }[];
  if (!rows.some((r) => r.user_id === userId)) return null;
  return rows.find((r) => r.user_id !== userId)?.profile ?? null;
}

/** Canais com mensagens não lidas (para destacar na barra lateral). */
export async function getUnreadChannelIds(channels: { id: string; last_message_at: string | null }[], userId: string) {
  const withMessages = channels.filter((c) => c.last_message_at);
  if (!withMessages.length) return new Set<string>();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("channel_read_states")
    .select("channel_id, last_read_at")
    .eq("user_id", userId)
    .in(
      "channel_id",
      withMessages.map((c) => c.id),
    );
  const read = new Map(((data ?? []) as { channel_id: string; last_read_at: string }[]).map((r) => [r.channel_id, r.last_read_at]));
  return new Set(
    withMessages
      .filter((c) => {
        const r = read.get(c.id);
        return !r || new Date(c.last_message_at!).getTime() > new Date(r).getTime();
      })
      .map((c) => c.id),
  );
}
