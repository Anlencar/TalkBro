"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { compareMessages, safeFileName } from "@/lib/chat/format";
import {
  ATTACHMENT_COLUMNS,
  messageColumns,
  PAGE_SIZE,
  type ChatAttachment,
  type ChatInitialData,
  type ChatMessage,
  type ChatReaction,
  type ChatScope,
} from "@/types/chat";

export type ConnectionState = "connecting" | "live" | "reconnecting";

interface TypingUser {
  userId: string;
  name: string;
  until: number;
}

interface BroadcastChange<T> {
  table?: string;
  operation?: "INSERT" | "UPDATE" | "DELETE";
  record?: T | null;
  old_record?: T | null;
}

/** Junta uma lista ordenada de mensagens com novas (por id e por client_nonce). */
function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (!incoming.length) return current;
  const list = [...current];
  for (const m of incoming) {
    const byId = list.findIndex((x) => x.id === m.id);
    if (byId >= 0) {
      list[byId] = { ...list[byId], ...m, status: "sent", error: undefined };
      continue;
    }
    const byNonce = m.client_nonce ? list.findIndex((x) => x.client_nonce === m.client_nonce && x.status !== "sent") : -1;
    if (byNonce >= 0) {
      list[byNonce] = { ...m, status: "sent", pendingFiles: list[byNonce]!.pendingFiles };
      continue;
    }
    list.push({ ...m, status: m.status ?? "sent" });
  }
  // Pendentes ficam sempre no fim, na ordem em que foram enviadas
  const sent = list.filter((x) => x.status === "sent" || !x.status).sort(compareMessages);
  const pending = list.filter((x) => x.status === "sending" || x.status === "failed");
  return [...sent, ...pending];
}

export function useChat(scope: ChatScope, initial: ChatInitialData, me: { id: string; name: string }) {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [messages, setMessages] = useState<ChatMessage[]>(() => mergeMessages([], initial.messages));
  const [attachments, setAttachments] = useState<Record<string, ChatAttachment[]>>(() => groupBy(initial.attachments));
  const [reactions, setReactions] = useState<ChatReaction[]>(initial.reactions);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [typing, setTyping] = useState<TypingUser[]>([]);
  const [replyTargets, setReplyTargets] = useState<Record<string, ChatMessage>>({});

  const channelRef = useRef<RealtimeChannel | null>(null);
  const everSubscribed = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const lastTypingSent = useRef(0);

  // ---------------------------------------------------------------
  // Dados auxiliares
  // ---------------------------------------------------------------
  const fetchAttachmentsAndReactions = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const [att, rea] = await Promise.all([
        supabase.from(scope.attachmentsTable).select(ATTACHMENT_COLUMNS).in("message_id", ids),
        scope.supportsReactions
          ? supabase.from("message_reactions").select("message_id, user_id, emoji").in("message_id", ids)
          : Promise.resolve({ data: [] as ChatReaction[] }),
      ]);
      if (att.data?.length) {
        setAttachments((prev) => ({ ...prev, ...groupBy(att.data as ChatAttachment[]) }));
      }
      if (rea.data?.length) {
        const fresh = rea.data as ChatReaction[];
        setReactions((prev) => [...prev.filter((r) => !ids.includes(r.message_id)), ...fresh]);
      }
    },
    [supabase, scope],
  );

  /** Busca o que chegou enquanto a conexão esteve fora (reconexão). */
  const catchUp = useCallback(async () => {
    const sent = messagesRef.current.filter((m) => m.status === "sent" || !m.status);
    const newest = sent[sent.length - 1];
    let q = supabase
      .from(scope.table)
      .select(messageColumns(scope))
      .eq(scope.fk, scope.id)
      .order("created_at", { ascending: true })
      .limit(100);
    if (newest) q = q.gte("created_at", newest.created_at);
    const { data } = await q;
    if (data?.length) {
      const list = data as unknown as ChatMessage[];
      setMessages((prev) => mergeMessages(prev, list));
      void fetchAttachmentsAndReactions(list.map((m) => m.id));
    }
  }, [supabase, scope, fetchAttachmentsAndReactions]);

  // ---------------------------------------------------------------
  // Realtime (uma assinatura por conversa)
  // ---------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const channel = supabase.channel(scope.topic, { config: { private: true, broadcast: { self: false } } });
    channelRef.current = channel;

    const onChange = (event: "INSERT" | "UPDATE" | "DELETE") => (msg: { payload: unknown }) => {
      const p = msg.payload as BroadcastChange<Record<string, unknown>>;
      const table = p.table;
      if (table === scope.table) {
        if (event === "DELETE") {
          const id = (p.old_record as { id?: string } | null)?.id;
          if (id) setMessages((prev) => prev.filter((m) => m.id !== id));
        } else if (p.record) {
          setMessages((prev) => mergeMessages(prev, [p.record as unknown as ChatMessage]));
        }
      } else if (table === scope.attachmentsTable) {
        if (event === "INSERT" && p.record) {
          const a = p.record as unknown as ChatAttachment;
          setAttachments((prev) => {
            const cur = prev[a.message_id] ?? [];
            if (cur.some((x) => x.id === a.id)) return prev;
            return { ...prev, [a.message_id]: [...cur, a] };
          });
        } else if (event === "DELETE" && p.old_record) {
          const a = p.old_record as unknown as ChatAttachment;
          setAttachments((prev) => ({ ...prev, [a.message_id]: (prev[a.message_id] ?? []).filter((x) => x.id !== a.id) }));
        }
      } else if (table === "message_reactions") {
        if (event === "INSERT" && p.record) {
          const r = p.record as unknown as ChatReaction;
          setReactions((prev) => (prev.some((x) => sameReaction(x, r)) ? prev : [...prev, r]));
        } else if (event === "DELETE" && p.old_record) {
          const r = p.old_record as unknown as ChatReaction;
          setReactions((prev) => prev.filter((x) => !sameReaction(x, r)));
        }
      }
    };

    channel
      .on("broadcast", { event: "INSERT" }, onChange("INSERT"))
      .on("broadcast", { event: "UPDATE" }, onChange("UPDATE"))
      .on("broadcast", { event: "DELETE" }, onChange("DELETE"))
      .on("broadcast", { event: "typing" }, (msg) => {
        const p = msg.payload as { userId?: string; name?: string };
        if (!p.userId || p.userId === me.id) return;
        const entry = { userId: p.userId, name: String(p.name ?? "Alguém").slice(0, 48), until: Date.now() + 4000 };
        setTyping((prev) => [...prev.filter((t) => t.userId !== p.userId), entry]);
      });

    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live");
          if (everSubscribed.current) void catchUp();
          everSubscribed.current = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (!cancelled) setConnection("reconnecting");
        }
      });
    })();

    return () => {
      cancelled = true;
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [supabase, scope, me.id, catchUp]);

  // Expira indicadores de "digitando"
  useEffect(() => {
    if (!typing.length) return;
    const t = setInterval(() => setTyping((prev) => prev.filter((x) => x.until > Date.now())), 1000);
    return () => clearInterval(t);
  }, [typing.length]);

  // Busca mensagens respondidas que não estão carregadas
  useEffect(() => {
    const loaded = new Set(messages.map((m) => m.id));
    const missing = [
      ...new Set(
        messages
          .map((m) => m.reply_to_id)
          .filter((id): id is string => !!id && !loaded.has(id) && !replyTargets[id]),
      ),
    ];
    if (!missing.length) return;
    void (async () => {
      const { data } = await supabase.from(scope.table).select(messageColumns(scope)).in("id", missing.slice(0, 50));
      if (data?.length) {
        setReplyTargets((prev) => {
          const next = { ...prev };
          for (const m of data as unknown as ChatMessage[]) next[m.id] = m;
          return next;
        });
      }
    })();
  }, [messages, replyTargets, supabase, scope]);

  // ---------------------------------------------------------------
  // Ações
  // ---------------------------------------------------------------
  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore) return;
    const oldest = messagesRef.current.find((m) => m.status === "sent" || !m.status);
    if (!oldest) return;
    setLoadingOlder(true);
    const { data, error } = await supabase
      .from(scope.table)
      .select(messageColumns(scope))
      .eq(scope.fk, scope.id)
      .lt("created_at", oldest.created_at)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(PAGE_SIZE);
    setLoadingOlder(false);
    if (error || !data) return;
    const list = data as unknown as ChatMessage[];
    setHasMore(list.length === PAGE_SIZE);
    setMessages((prev) => mergeMessages(prev, list));
    void fetchAttachmentsAndReactions(list.map((m) => m.id));
  }, [supabase, scope, hasMore, loadingOlder, fetchAttachmentsAndReactions]);

  /** Envia (ou reenvia) uma mensagem. Idempotente pelo client_nonce. */
  const deliver = useCallback(
    async (pending: ChatMessage) => {
      const insert = {
        [scope.fk]: scope.id,
        content: pending.content,
        reply_to_id: pending.reply_to_id,
        client_nonce: pending.client_nonce,
      };
      let { data, error } = await supabase.from(scope.table).insert(insert).select(messageColumns(scope)).single();

      // Já existia (reenvio após falha de rede): recupera a mensagem pelo nonce
      if (error?.code === "23505" && pending.client_nonce) {
        const res = await supabase
          .from(scope.table)
          .select(messageColumns(scope))
          .eq("client_nonce", pending.client_nonce)
          .eq("author_id", me.id)
          .maybeSingle();
        data = res.data;
        error = res.error;
      }

      if (error || !data) {
        const msg = friendlyError(error, "Não foi possível enviar.");
        setMessages((prev) =>
          prev.map((m) => (m.client_nonce === pending.client_nonce ? { ...m, status: "failed", error: msg } : m)),
        );
        return;
      }

      const saved = data as unknown as ChatMessage;
      setMessages((prev) => mergeMessages(prev, [{ ...saved, pendingFiles: pending.pendingFiles }]));

      // Anexos: sobe os arquivos e registra cada um
      const files = pending.pendingFiles ?? [];
      if (files.length) {
        const failed: string[] = [];
        for (const file of files) {
          const path = `${scope.storagePrefix}/${me.id}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
          const up = await supabase.storage.from("attachments").upload(path, file, {
            contentType: file.type,
            upsert: false,
          });
          if (up.error) {
            failed.push(file.name);
            continue;
          }
          const dims = file.type.startsWith("image/") ? await imageSize(file) : null;
          const { data: att, error: attErr } = await supabase
            .from(scope.attachmentsTable)
            .insert({
              message_id: saved.id,
              storage_path: path,
              file_name: file.name.slice(0, 255),
              content_type: file.type,
              size_bytes: file.size,
              width: dims?.width ?? null,
              height: dims?.height ?? null,
            })
            .select(ATTACHMENT_COLUMNS)
            .single();
          if (attErr || !att) {
            failed.push(file.name);
            await supabase.storage.from("attachments").remove([path]);
            continue;
          }
          const a = att as unknown as ChatAttachment;
          setAttachments((prev) => {
            const cur = prev[a.message_id] ?? [];
            return cur.some((x) => x.id === a.id) ? prev : { ...prev, [a.message_id]: [...cur, a] };
          });
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === saved.id
              ? {
                  ...m,
                  pendingFiles: undefined,
                  error: failed.length ? `Falha ao anexar: ${failed.join(", ")}` : undefined,
                }
              : m,
          ),
        );
      }
    },
    [supabase, scope, me.id],
  );

  const send = useCallback(
    (content: string, replyTo: string | null, files: File[]) => {
      const nonce = crypto.randomUUID();
      const optimistic: ChatMessage = {
        id: `pending-${nonce}`,
        ...(scope.kind === "channel" ? { channel_id: scope.id } : { conversation_id: scope.id }),
        author_id: me.id,
        content,
        reply_to_id: replyTo,
        client_nonce: nonce,
        edited_at: null,
        created_at: new Date().toISOString(),
        status: "sending",
        pendingFiles: files.length ? files : undefined,
      };
      setMessages((prev) => [...prev, optimistic]);
      void deliver(optimistic);
    },
    [scope, me.id, deliver],
  );

  const retry = useCallback(
    (nonce: string) => {
      const m = messagesRef.current.find((x) => x.client_nonce === nonce);
      if (!m) return;
      setMessages((prev) => prev.map((x) => (x.client_nonce === nonce ? { ...x, status: "sending", error: undefined } : x)));
      void deliver({ ...m, status: "sending" });
    },
    [deliver],
  );

  const discard = useCallback((nonce: string) => {
    setMessages((prev) => prev.filter((x) => !(x.client_nonce === nonce && x.status !== "sent")));
  }, []);

  const edit = useCallback(
    async (id: string, content: string): Promise<string | null> => {
      const { data, error } = await supabase
        .from(scope.table)
        .update({ content })
        .eq("id", id)
        .select(messageColumns(scope))
        .single();
      if (error || !data) return friendlyError(error, "Não foi possível editar.");
      setMessages((prev) => mergeMessages(prev, [data as unknown as ChatMessage]));
      return null;
    },
    [supabase, scope],
  );

  const remove = useCallback(
    async (id: string): Promise<string | null> => {
      const paths = (attachments[id] ?? []).map((a) => a.storage_path);
      const { error } = await supabase.from(scope.table).delete().eq("id", id);
      if (error) return friendlyError(error, "Não foi possível excluir.");
      setMessages((prev) => prev.filter((m) => m.id !== id));
      // Remove arquivos do autor (a política do Storage só permite ao dono)
      if (paths.length) void supabase.storage.from("attachments").remove(paths);
      return null;
    },
    [supabase, scope, attachments],
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string): Promise<string | null> => {
      if (!scope.supportsReactions) return null;
      const mine = reactions.some((r) => r.message_id === messageId && r.user_id === me.id && r.emoji === emoji);
      const r: ChatReaction = { message_id: messageId, user_id: me.id, emoji };
      if (mine) {
        setReactions((prev) => prev.filter((x) => !sameReaction(x, r)));
        const { error } = await supabase
          .from("message_reactions")
          .delete()
          .match({ message_id: messageId, user_id: me.id, emoji });
        if (error) {
          setReactions((prev) => [...prev, r]);
          return friendlyError(error);
        }
      } else {
        setReactions((prev) => [...prev, r]);
        const { error } = await supabase.from("message_reactions").insert({ message_id: messageId, emoji });
        if (error && error.code !== "23505") {
          setReactions((prev) => prev.filter((x) => !sameReaction(x, r)));
          return friendlyError(error);
        }
      }
      return null;
    },
    [supabase, scope, reactions, me.id],
  );

  const togglePin = useCallback(
    async (messageId: string, pinned: boolean): Promise<string | null> => {
      const { error } = await supabase.rpc("set_message_pinned", { p_message: messageId, p_pinned: pinned });
      if (error) return friendlyError(error);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, pinned_at: pinned ? new Date().toISOString() : null } : m)),
      );
      return null;
    },
    [supabase],
  );

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < 2500 || !channelRef.current) return;
    lastTypingSent.current = now;
    void channelRef.current.send({ type: "broadcast", event: "typing", payload: { userId: me.id, name: me.name } });
  }, [me.id, me.name]);

  return {
    messages,
    attachments,
    reactions,
    replyTargets,
    hasMore,
    loadingOlder,
    connection,
    typing,
    loadOlder,
    send,
    retry,
    discard,
    edit,
    remove,
    toggleReaction,
    togglePin,
    notifyTyping,
  };
}

function groupBy(list: ChatAttachment[]): Record<string, ChatAttachment[]> {
  const out: Record<string, ChatAttachment[]> = {};
  for (const a of list) (out[a.message_id] ??= []).push(a);
  return out;
}

function sameReaction(a: ChatReaction, b: ChatReaction) {
  return a.message_id === b.message_id && a.user_id === b.user_id && a.emoji === b.emoji;
}

function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
