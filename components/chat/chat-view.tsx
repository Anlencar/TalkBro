"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Loader2, WifiOff } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { useChat } from "@/hooks/use-chat";
import { encodeServerEmojis, type ServerEmoji } from "@/lib/chat/emojis";
import { encodeMentions, formatDay, isGrouped } from "@/lib/chat/format";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { CHAT_PROFILE_COLUMNS, type ChatInitialData, type ChatMessage, type ChatPermissions, type ChatProfile, type ChatScope } from "@/types/chat";
import { Composer } from "./composer";
import { MessageItem } from "./message-item";

interface ChatViewProps {
  /** Emojis personalizados do servidor (vazio em DMs) */
  serverEmojis?: ServerEmoji[];
  scope: ChatScope;
  initial: ChatInitialData;
  me: ChatProfile;
  members: ChatProfile[];
  permissions: ChatPermissions;
  placeholder: string;
  welcome: { title: string; description: string };
}

export function ChatView({ scope, initial, me, members, permissions, placeholder, welcome, serverEmojis = [] }: ChatViewProps) {
  const toast = useToast();
  const meName = me.display_name || me.username;
  const chat = useChat(scope, initial, { id: me.id, name: meName });
  const { messages } = chat;

  // ---------------------------------------------------------------
  // Perfis (membros conhecidos + autores buscados sob demanda)
  // ---------------------------------------------------------------
  const [extraProfiles, setExtraProfiles] = useState<Record<string, ChatProfile>>({});
  const profiles = useMemo(() => {
    const map: Record<string, ChatProfile> = { ...extraProfiles };
    for (const p of members) map[p.id] = p;
    map[me.id] = me;
    return map;
  }, [members, me, extraProfiles]);

  useEffect(() => {
    const missing = [
      ...new Set(messages.map((m) => m.author_id).filter((id): id is string => !!id && !profiles[id])),
    ];
    if (!missing.length) return;
    void getSupabaseBrowserClient()
      .from("profiles")
      .select(CHAT_PROFILE_COLUMNS)
      .in("id", missing.slice(0, 100))
      .then(({ data }) => {
        if (!data?.length) return;
        setExtraProfiles((prev) => {
          const next = { ...prev };
          for (const p of data as ChatProfile[]) next[p.id] = p;
          return next;
        });
      });
  }, [messages, profiles]);

  const nameOf = useCallback(
    (id: string) => {
      const p = profiles[id];
      return p ? p.display_name || p.username : undefined;
    },
    [profiles],
  );
  const usernameOf = useCallback((id: string) => profiles[id]?.username, [profiles]);

  // ---------------------------------------------------------------
  // Estado de UI
  // ---------------------------------------------------------------
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const [firstUnreadId] = useState(() => {
    if (!initial.lastReadAt) return null;
    return initial.messages.find((m) => m.created_at > initial.lastReadAt! && m.author_id !== me.id)?.id ?? null;
  });

  // ---------------------------------------------------------------
  // Leitura (indicador de não lidas)
  // ---------------------------------------------------------------
  const lastMarked = useRef(0);
  const markRead = useCallback(() => {
    const now = Date.now();
    if (now - lastMarked.current < 4000 || document.visibilityState !== "visible") return;
    lastMarked.current = now;
    const supabase = getSupabaseBrowserClient();
    const at = new Date().toISOString();
    if (scope.kind === "channel") {
      void supabase
        .from("channel_read_states")
        .upsert({ user_id: me.id, channel_id: scope.id, last_read_at: at }, { onConflict: "user_id,channel_id" });
    } else {
      void supabase
        .from("direct_conversation_members")
        .update({ last_read_at: at })
        .eq("conversation_id", scope.id)
        .eq("user_id", me.id);
    }
  }, [scope, me.id]);

  useEffect(() => {
    markRead();
    const onFocus = () => markRead();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [markRead]);

  // ---------------------------------------------------------------
  // Rolagem
  // ---------------------------------------------------------------
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const prevFirstId = useRef<string | undefined>(undefined);
  const prevLastId = useRef<string | undefined>(undefined);
  const prevHeight = useRef(0);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setNewBelow(0);
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = messages[0]?.id;
    const last = messages[messages.length - 1];

    if (prevFirstId.current === undefined) {
      // Primeira renderização: vai para a primeira não lida ou para o fim
      const target = firstUnreadId ? document.getElementById(`unread-divider`) : null;
      if (target) target.scrollIntoView({ block: "center" });
      else el.scrollTop = el.scrollHeight;
    } else if (first !== prevFirstId.current && prevLastId.current === last?.id) {
      // Mensagens antigas foram carregadas no topo: mantém a posição
      el.scrollTop += el.scrollHeight - prevHeight.current;
    } else if (last && last.id !== prevLastId.current) {
      if (atBottom.current || last.author_id === me.id) {
        el.scrollTop = el.scrollHeight;
        markRead();
      } else {
        setNewBelow((n) => n + 1);
      }
    }
    prevFirstId.current = first;
    prevLastId.current = last?.id;
    prevHeight.current = el.scrollHeight;
  }, [messages, me.id, markRead, firstUnreadId]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (atBottom.current && newBelow) {
      setNewBelow(0);
      markRead();
    }
    if (el.scrollTop < 300 && chat.hasMore && !chat.loadingOlder) {
      prevHeight.current = el.scrollHeight;
      void chat.loadOlder();
    }
  };

  const jumpTo = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) {
      toast.info("Mensagem fora do histórico carregado", "Role para cima para carregar mensagens antigas.");
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("bg-accent/10");
    setTimeout(() => el.classList.remove("bg-accent/10"), 1500);
  };

  // ---------------------------------------------------------------
  // Ações
  // ---------------------------------------------------------------
  const mentionables = useMemo(
    () => members.map((p) => ({ id: p.id, username: p.username })),
    [members],
  );

  const handleSend = (text: string, files: File[]) => {
    chat.send(encodeServerEmojis(encodeMentions(text, mentionables), serverEmojis), replyTo?.id ?? null, files);
    setReplyTo(null);
    atBottom.current = true;
  };

  const report = (err: string | null) => {
    if (err) toast.error("Não deu certo", err);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    const err = await chat.remove(toDelete.id);
    setDeleting(false);
    setToDelete(null);
    report(err);
  };

  const typingNames = chat.typing.map((t) => t.name);
  const loadedIds = useMemo(() => new Set(messages.map((m) => m.id)), [messages]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {chat.connection === "reconnecting" && (
        <div className="flex items-center gap-2 bg-warning/15 px-4 py-1.5 text-xs font-medium text-warning" role="status">
          <WifiOff className="h-3.5 w-3.5" /> Conexão instável — reconectando. Suas mensagens serão sincronizadas.
        </div>
      )}

      <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto pb-4" aria-live="polite">
        {chat.hasMore ? (
          <div className="flex justify-center py-4">
            {chat.loadingOlder ? (
              <Loader2 className="h-5 w-5 animate-spin text-faint" />
            ) : (
              <button className="text-xs text-accent hover:underline" onClick={() => void chat.loadOlder()}>
                Carregar mensagens anteriores
              </button>
            )}
          </div>
        ) : (
          <div className="px-4 pb-2 pt-10">
            <Image src="/images/branding/talkbro-mascot-head.png" alt="" width={64} height={64} className="mb-3 rounded-2xl" />
            <h2 className="font-display text-2xl font-extrabold">{welcome.title}</h2>
            <p className="text-sm text-muted">{welcome.description}</p>
          </div>
        )}

        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const replyMsg = m.reply_to_id ? messages.find((x) => x.id === m.reply_to_id) ?? chat.replyTargets[m.reply_to_id] : undefined;
          const canDelete = m.author_id === me.id || permissions.canManageMessages;
          return (
            <Fragment key={m.client_nonce && m.status !== "sent" ? `n-${m.client_nonce}` : m.id}>
              {newDay && (
                <div className="mx-4 mt-5 flex items-center gap-3 text-[11px] font-semibold text-faint" role="separator">
                  <span className="h-px flex-1 bg-line" />
                  {formatDay(m.created_at)}
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              {m.id === firstUnreadId && (
                <div id="unread-divider" className="mx-4 mt-3 flex items-center gap-2 text-[11px] font-bold uppercase text-danger" role="separator">
                  <span className="h-px flex-1 bg-danger/60" /> Novas mensagens
                </div>
              )}
              <MessageItem
                message={m}
                author={m.author_id ? profiles[m.author_id] : undefined}
                grouped={!newDay && isGrouped(prev, m) && m.id !== firstUnreadId}
                meId={me.id}
                attachments={chat.attachments[m.id] ?? []}
                reactions={scope.supportsReactions ? chat.reactions.filter((r) => r.message_id === m.id) : []}
                replyTo={
                  m.reply_to_id
                    ? { message: replyMsg, author: replyMsg?.author_id ? profiles[replyMsg.author_id] : undefined }
                    : null
                }
                nameOf={nameOf}
                usernameOf={usernameOf}
                canReact={scope.supportsReactions && permissions.canReact}
                canPin={scope.supportsPins && permissions.canPin}
                canDelete={canDelete}
                isEditing={editingId === m.id}
                onReply={() => setReplyTo(m)}
                onEditStart={() => setEditingId(m.id)}
                onEditCancel={() => setEditingId(null)}
                onEditSave={async (content) => {
                  const err = await chat.edit(m.id, encodeServerEmojis(encodeMentions(content, mentionables), serverEmojis));
                  if (!err) setEditingId(null);
                  return err;
                }}
                onDelete={() => setToDelete(m)}
                onReact={(emoji) => void chat.toggleReaction(m.id, emoji).then(report)}
                onTogglePin={() => void chat.togglePin(m.id, !m.pinned_at).then(report)}
                onRetry={() => m.client_nonce && chat.retry(m.client_nonce)}
                onDiscard={() => m.client_nonce && chat.discard(m.client_nonce)}
                onJumpTo={(id) => (loadedIds.has(id) ? jumpTo(id) : toast.info("Mensagem fora do histórico carregado"))}
              />
            </Fragment>
          );
        })}
      </div>

      {newBelow > 0 && (
        <div className="relative">
          <button
            onClick={() => scrollToBottom(true)}
            className="absolute -top-12 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-white shadow-glow animate-slide-up"
          >
            <ArrowDown className="h-4 w-4" /> {newBelow} {newBelow === 1 ? "nova mensagem" : "novas mensagens"}
          </button>
        </div>
      )}

      <div className="h-5 px-5 text-xs text-muted" aria-live="polite">
        {typingNames.length > 0 &&
          (typingNames.length === 1
            ? `${typingNames[0]} está digitando…`
            : typingNames.length <= 3
              ? `${typingNames.join(", ")} estão digitando…`
              : "Várias pessoas estão digitando…")}
      </div>

      <Composer
        serverEmojis={serverEmojis}
        placeholder={placeholder}
        disabledReason={permissions.canSend ? undefined : permissions.sendBlockedReason}
        canAttach={permissions.canAttach}
        members={members.filter((p) => p.id !== me.id)}
        replyingTo={
          replyTo
            ? { id: replyTo.id, name: (replyTo.author_id && nameOf(replyTo.author_id)) || "mensagem" }
            : null
        }
        onCancelReply={() => setReplyTo(null)}
        onSend={handleSend}
        onTyping={chat.notifyTyping}
      />

      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Excluir mensagem?"
        description="Essa ação não pode ser desfeita."
      >
        {toDelete && (
          <blockquote className="mb-5 max-h-32 overflow-hidden rounded-lg border border-line bg-surface-2 p-3 text-sm text-muted">
            {toDelete.content.replace(/<@([0-9a-fA-F-]{36})>/g, (_, id: string) => `@${usernameOf(id) ?? "usuário"}`) ||
              "Mensagem com anexo"}
          </blockquote>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setToDelete(null)}>
            Cancelar
          </Button>
          <Button variant="danger" loading={deleting} onClick={() => void confirmDelete()}>
            Excluir
          </Button>
        </div>
      </Modal>
    </div>
  );
}
