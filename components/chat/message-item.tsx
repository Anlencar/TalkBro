"use client";

import { memo, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Paperclip, Pencil, Pin, PinOff, Reply, SmilePlus, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { formatDateTime, formatTime, QUICK_REACTIONS } from "@/lib/chat/format";
import { cn } from "@/lib/utils";
import type { ChatAttachment, ChatMessage, ChatProfile, ChatReaction } from "@/types/chat";
import { AttachmentView } from "./attachment-view";
import { MessageContent } from "./message-content";

export interface MessageItemProps {
  message: ChatMessage;
  author?: ChatProfile;
  grouped: boolean;
  meId: string;
  attachments: ChatAttachment[];
  reactions: ChatReaction[];
  replyTo?: { message?: ChatMessage; author?: ChatProfile } | null;
  nameOf: (id: string) => string | undefined;
  usernameOf: (id: string) => string | undefined;
  canReact: boolean;
  canPin: boolean;
  canDelete: boolean;
  isEditing: boolean;
  onReply: () => void;
  onEditStart: () => void;
  onEditSave: (content: string) => Promise<string | null>;
  onEditCancel: () => void;
  onDelete: () => void;
  onReact: (emoji: string) => void;
  onTogglePin: () => void;
  onRetry: () => void;
  onDiscard: () => void;
  onJumpTo: (id: string) => void;
}

function ToolbarButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="rounded-md p-1.5 text-muted transition hover:bg-surface-3 hover:text-fg"
    >
      {children}
    </button>
  );
}

export const MessageItem = memo(function MessageItem(props: MessageItemProps) {
  const { message: m, author, grouped, meId, attachments, reactions, replyTo, nameOf } = props;
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const mine = m.author_id === meId;
  const pending = m.status === "sending" || m.status === "failed";
  const mentionsMe = !!m.mentions?.includes(meId) || !!m.mention_everyone;
  const name = author ? author.display_name || author.username : m.author_id ? "Usuário" : "Usuário removido";

  useEffect(() => {
    if (!pickerOpen) return;
    const close = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [pickerOpen]);

  // Agrupa reações por emoji
  const grouped_reactions = new Map<string, { count: number; mine: boolean }>();
  for (const r of reactions) {
    const g = grouped_reactions.get(r.emoji) ?? { count: 0, mine: false };
    g.count++;
    if (r.user_id === meId) g.mine = true;
    grouped_reactions.set(r.emoji, g);
  }

  return (
    <div
      id={`msg-${m.id}`}
      className={cn(
        "group relative flex gap-3 px-4 transition-colors hover:bg-surface-2/60",
        grouped && !m.reply_to_id ? "py-0.5" : "mt-3 py-1",
        mentionsMe && "border-l-2 border-warning bg-warning/5",
        pending && "opacity-70",
      )}
    >
      {/* Coluna do avatar / horário */}
      <div className="w-10 shrink-0">
        {grouped && !m.reply_to_id ? (
          <span className="invisible block pt-1 text-right text-[10px] text-faint group-hover:visible">
            {formatTime(m.created_at)}
          </span>
        ) : (
          <Avatar src={author?.avatar_url} alt="" size={40} />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {m.reply_to_id && (
          <button
            type="button"
            onClick={() => props.onJumpTo(m.reply_to_id!)}
            className="mb-0.5 flex max-w-full items-center gap-1.5 text-left text-xs text-muted hover:text-fg"
          >
            <Reply className="h-3 w-3 shrink-0 -scale-x-100" aria-hidden />
            {replyTo?.message ? (
              <>
                <span className="font-semibold text-fg/80">
                  @{replyTo.author ? replyTo.author.display_name || replyTo.author.username : "usuário"}
                </span>
                <span className="truncate">{replyTo.message.content || "Anexo"}</span>
              </>
            ) : (
              <span className="italic">Mensagem original indisponível</span>
            )}
          </button>
        )}

        {(!grouped || m.reply_to_id) && (
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-fg">{name}</span>
            <time className="text-xs text-faint" dateTime={m.created_at} title={new Date(m.created_at).toLocaleString("pt-BR")}>
              {formatDateTime(m.created_at)}
            </time>
            {m.pinned_at && <Pin className="h-3 w-3 text-accent" aria-label="Mensagem fixada" />}
          </div>
        )}

        {props.isEditing ? (
          <EditBox initial={m.content} usernameOf={props.usernameOf} onSave={props.onEditSave} onCancel={props.onEditCancel} />
        ) : (
          <>
            <MessageContent content={m.content} meId={meId} nameOf={nameOf} />
            {m.edited_at && <span className="text-[11px] text-faint"> (editado)</span>}
          </>
        )}

        {/* Anexos enviados e em envio */}
        {(attachments.length > 0 || m.pendingFiles?.length) && (
          <div className="mt-1.5 flex flex-col gap-2">
            {attachments.map((a) => (
              <AttachmentView key={a.id} attachment={a} />
            ))}
            {m.pendingFiles?.map((f, i) => (
              <div key={i} className="flex max-w-sm items-center gap-2 rounded-xl border border-dashed border-line p-2.5 text-sm text-muted">
                <Paperclip className="h-4 w-4" /> <span className="truncate">{f.name}</span>
                <Loader2 className="ml-auto h-4 w-4 animate-spin" />
              </div>
            ))}
          </div>
        )}

        {/* Estado de envio */}
        {m.status === "sending" && <p className="mt-0.5 text-[11px] text-faint">Enviando…</p>}
        {m.status === "failed" && (
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-danger">
            <AlertCircle className="h-3.5 w-3.5" /> {m.error ?? "Falha ao enviar."}
            <button className="font-semibold underline" onClick={props.onRetry}>
              Tentar de novo
            </button>
            <button className="text-muted underline" onClick={props.onDiscard}>
              Descartar
            </button>
          </p>
        )}
        {m.status !== "failed" && m.error && <p className="mt-0.5 text-xs text-danger">{m.error}</p>}

        {/* Reações */}
        {grouped_reactions.size > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {[...grouped_reactions.entries()].map(([emoji, g]) => (
              <button
                key={emoji}
                type="button"
                disabled={!props.canReact}
                onClick={() => props.onReact(emoji)}
                className={cn(
                  "flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-sm transition",
                  g.mine ? "border-accent bg-accent/15 text-fg" : "border-line bg-surface-2 text-muted hover:border-faint",
                )}
                aria-pressed={g.mine}
                aria-label={`${emoji} ${g.count}`}
              >
                <span>{emoji}</span>
                <span className="text-xs font-semibold">{g.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Barra de ações ao passar o mouse */}
      {!pending && !props.isEditing && (
        <div
          ref={pickerRef}
          className={cn(
            "absolute -top-4 right-4 z-10 items-center rounded-lg border border-line bg-surface p-0.5 shadow-lg",
            pickerOpen ? "flex" : "hidden group-hover:flex group-focus-within:flex",
          )}
        >
          {props.canReact && (
            <ToolbarButton label="Reagir" onClick={() => setPickerOpen((o) => !o)}>
              <SmilePlus className="h-4 w-4" />
            </ToolbarButton>
          )}
          <ToolbarButton label="Responder" onClick={props.onReply}>
            <Reply className="h-4 w-4" />
          </ToolbarButton>
          {mine && (
            <ToolbarButton label="Editar" onClick={props.onEditStart}>
              <Pencil className="h-4 w-4" />
            </ToolbarButton>
          )}
          {props.canPin && (
            <ToolbarButton label={m.pinned_at ? "Desafixar" : "Fixar"} onClick={props.onTogglePin}>
              {m.pinned_at ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
            </ToolbarButton>
          )}
          {props.canDelete && (
            <ToolbarButton label="Excluir" onClick={props.onDelete}>
              <Trash2 className="h-4 w-4 text-danger" />
            </ToolbarButton>
          )}

          {pickerOpen && (
            <div className="absolute right-0 top-9 flex gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-2xl animate-fade-in">
              {QUICK_REACTIONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  className="rounded-lg p-1.5 text-lg transition hover:scale-110 hover:bg-surface-2"
                  onClick={() => {
                    props.onReact(e);
                    setPickerOpen(false);
                  }}
                  aria-label={`Reagir com ${e}`}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function EditBox({
  initial,
  usernameOf,
  onSave,
  onCancel,
}: {
  initial: string;
  usernameOf: (id: string) => string | undefined;
  onSave: (content: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  // Mostra menções como @usuario para edição; o composer pai reconverte ao salvar
  const [value, setValue] = useState(() =>
    initial.replace(/<@([0-9a-fA-F-]{36})>/g, (match, id: string) => {
      const n = usernameOf(id);
      return n ? `@${n}` : match;
    }),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, []);

  const save = async () => {
    if (!value.trim() || saving) return;
    setSaving(true);
    const err = await onSave(value.trim());
    setSaving(false);
    if (err) setError(err);
  };

  return (
    <div className="mt-1">
      <textarea
        ref={ref}
        value={value}
        maxLength={4000}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void save();
          } else if (e.key === "Escape") onCancel();
        }}
        rows={Math.min(8, value.split("\n").length + 1)}
        className="w-full resize-none rounded-lg border border-line bg-surface-2 px-3 py-2 text-[15px] text-fg focus:border-accent focus:outline-none"
      />
      <p className="text-[11px] text-faint">
        Esc para <button className="text-accent hover:underline" onClick={onCancel}>cancelar</button> • Enter para{" "}
        <button className="text-accent hover:underline" onClick={() => void save()}>salvar</button>
        {error && <span className="ml-2 text-danger">{error}</span>}
      </p>
    </div>
  );
}
