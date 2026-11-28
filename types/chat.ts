import type { Profile } from "./models";

export type ChatKind = "channel" | "dm";

/** Configuração de onde as mensagens vivem (canal de servidor ou DM). */
export interface ChatScope {
  kind: ChatKind;
  id: string;
  table: "messages" | "direct_messages";
  fk: "channel_id" | "conversation_id";
  attachmentsTable: "message_attachments" | "direct_message_attachments";
  /** Prefixo do caminho no bucket "attachments" (sem o user_id) */
  storagePrefix: string;
  /** Tópico privado do Realtime */
  topic: string;
  supportsReactions: boolean;
  supportsPins: boolean;
}

export type SendStatus = "sending" | "failed" | "sent";

export interface ChatAttachment {
  id: string;
  message_id: string;
  storage_path: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  width?: number | null;
  height?: number | null;
}

export interface ChatMessage {
  id: string;
  channel_id?: string;
  conversation_id?: string;
  author_id: string | null;
  content: string;
  reply_to_id: string | null;
  client_nonce: string | null;
  mentions?: string[];
  mention_everyone?: boolean;
  pinned_at?: string | null;
  edited_at: string | null;
  created_at: string;
  /** Mensagens estilizadas (só bots) */
  embeds?: ChatEmbed[] | null;
  /** Somente no cliente */
  status?: SendStatus;
  error?: string;
  pendingFiles?: File[];
}

export interface ChatReaction {
  message_id: string;
  user_id: string;
  emoji: string;
}

export type ChatProfile = Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> &
  Partial<Pick<Profile, "avatar_decoration" | "decoration_meta" | "name_style" | "premium_until" | "is_bot">>;

/** Colunas de perfil usadas no chat (moldura, estilo do nome, selo de bot) */
export const CHAT_PROFILE_COLUMNS =
  "id, username, display_name, avatar_url, avatar_decoration, decoration_meta, name_style, premium_until, is_bot";

/** Mensagem estilizada enviada por bots */
export interface ChatEmbed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string;
  author?: { name?: string; url?: string; icon_url?: string };
  footer?: { text?: string; icon_url?: string };
  image?: { url?: string };
  thumbnail?: { url?: string };
  fields?: { name?: string; value?: string; inline?: boolean }[];
}

export interface ChatInitialData {
  messages: ChatMessage[];
  attachments: ChatAttachment[];
  reactions: ChatReaction[];
  hasMore: boolean;
  lastReadAt: string | null;
}

export interface ChatPermissions {
  canSend: boolean;
  canAttach: boolean;
  canReact: boolean;
  canPin: boolean;
  canManageMessages: boolean;
  /** Motivo mostrado no campo de mensagem quando não pode enviar */
  sendBlockedReason?: string;
}

export function channelScope(channelId: string): ChatScope {
  return {
    kind: "channel",
    id: channelId,
    table: "messages",
    fk: "channel_id",
    attachmentsTable: "message_attachments",
    storagePrefix: channelId,
    topic: `channel:${channelId}`,
    supportsReactions: true,
    supportsPins: true,
  };
}

export function dmScope(conversationId: string): ChatScope {
  return {
    kind: "dm",
    id: conversationId,
    table: "direct_messages",
    fk: "conversation_id",
    attachmentsTable: "direct_message_attachments",
    storagePrefix: `dm/${conversationId}`,
    topic: `dm:${conversationId}`,
    supportsReactions: false,
    supportsPins: false,
  };
}

export const MESSAGE_COLUMNS_CHANNEL =
  "id, channel_id, author_id, content, reply_to_id, client_nonce, mentions, mention_everyone, pinned_at, edited_at, created_at, embeds";
export const MESSAGE_COLUMNS_DM = "id, conversation_id, author_id, content, reply_to_id, client_nonce, edited_at, created_at";
export const ATTACHMENT_COLUMNS = "id, message_id, storage_path, file_name, content_type, size_bytes, width, height";

export const messageColumns = (scope: ChatScope) =>
  scope.kind === "channel" ? MESSAGE_COLUMNS_CHANNEL : MESSAGE_COLUMNS_DM;

export const PAGE_SIZE = 50;
