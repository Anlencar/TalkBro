"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Paperclip, Send, Smile, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { useToast } from "@/components/ui/toaster";
import { customEmojiSrc, TB_EMOJIS, tbEmojiSrc, UNICODE_EMOJIS, type ServerEmoji } from "@/lib/chat/emojis";
import { ALLOWED_FILE_TYPES, checkFile, MAX_FILES_PER_MESSAGE, MAX_MESSAGE_LENGTH } from "@/lib/chat/format";
import { cn } from "@/lib/utils";
import type { ChatProfile } from "@/types/chat";

interface ComposerProps {
  serverEmojis?: ServerEmoji[];
  placeholder: string;
  disabledReason?: string;
  canAttach: boolean;
  members: ChatProfile[];
  replyingTo?: { id: string; name: string } | null;
  onCancelReply: () => void;
  onSend: (text: string, files: File[]) => void;
  onTyping: () => void;
}

export function Composer(props: ComposerProps) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Auto-ajuste de altura
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  useEffect(() => {
    if (props.replyingTo) textareaRef.current?.focus();
  }, [props.replyingTo]);

  // Fecha o seletor de emojis ao clicar fora ou apertar Esc
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!emojiOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (t.closest?.("[data-emoji-toggle]")) return;
      if (emojiWrapRef.current && !emojiWrapRef.current.contains(t)) setEmojiOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [emojiOpen]);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    return props.members
      .filter((m) => m.username.toLowerCase().startsWith(q) || (m.display_name ?? "").toLowerCase().startsWith(q))
      .slice(0, 6);
  }, [mention, props.members]);

  const addFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list);
    const accepted: File[] = [];
    for (const f of incoming) {
      const c = checkFile(f);
      if (!c.ok) toast.error("Arquivo recusado", c.reason);
      else accepted.push(f);
    }
    setFiles((prev) => {
      const next = [...prev, ...accepted];
      if (next.length > MAX_FILES_PER_MESSAGE) {
        toast.error("Muitos arquivos", `Máximo de ${MAX_FILES_PER_MESSAGE} por mensagem.`);
      }
      return next.slice(0, MAX_FILES_PER_MESSAGE);
    });
  };

  const detectMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = before.match(/(^|\s)@([a-zA-Z0-9_.]{0,32})$/);
    if (m) {
      setMention({ query: m[2] ?? "", start: caret - (m[2]?.length ?? 0) - 1 });
      setMentionIndex(0);
    } else setMention(null);
  };

  const applyMention = (user: ChatProfile) => {
    if (!mention) return;
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? text.length;
    const next = `${text.slice(0, mention.start)}@${user.username} ${text.slice(caret)}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + user.username.length + 2;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  const insertAtCursor = (value: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const needsSpace = start > 0 && !/\s$/.test(text.slice(0, start));
    const piece = `${needsSpace ? " " : ""}${value} `;
    const next = text.slice(0, start) + piece + text.slice(end);
    setText(next.slice(0, MAX_MESSAGE_LENGTH));
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + piece.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const submit = () => {
    const value = text.trim();
    if (!value && !files.length) return;
    if (value.length > MAX_MESSAGE_LENGTH) {
      toast.error("Mensagem muito longa", `O limite é de ${MAX_MESSAGE_LENGTH} caracteres.`);
      return;
    }
    props.onSend(value, files);
    setText("");
    setFiles([]);
    setMention(null);
    setEmojiOpen(false);
  };

  if (props.disabledReason) {
    return (
      <div className="px-4 pb-4">
        <div className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-muted">{props.disabledReason}</div>
      </div>
    );
  }

  return (
    <div
      className="relative px-4 pb-4"
      onDragOver={(e) => {
        if (props.canAttach && e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!props.canAttach || !e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles(e.dataTransfer.files);
      }}
    >
      {/* Sugestões de menção */}
      {mention && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute bottom-full left-4 right-4 mb-1 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-2xl animate-fade-in"
        >
          <li className="px-2 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-faint">Membros</li>
          {suggestions.map((u, i) => (
            <li key={u.id}>
              <button
                type="button"
                role="option"
                aria-selected={i === mentionIndex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyMention(u);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm",
                  i === mentionIndex ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2",
                )}
              >
                <Avatar src={u.avatar_url} alt="" size={24} />
                <span className="font-medium text-fg">{u.display_name || u.username}</span>
                <span className="text-xs text-faint">@{u.username}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {emojiOpen && (
        <div
          ref={emojiWrapRef}
          className="absolute bottom-full right-4 z-30 mb-2 max-h-[22rem] w-80 overflow-y-auto rounded-3xl border border-line bg-surface p-3 shadow-2xl animate-slide-up"
        >
          {props.serverEmojis && props.serverEmojis.length > 0 && (
            <>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-faint">Deste servidor</p>
              <div className="mb-3 grid grid-cols-6 gap-1">
                {props.serverEmojis.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => insertAtCursor(`:${e.name}:`)}
                    title={`:${e.name}:`}
                    aria-label={e.name}
                    className="flex h-11 w-11 items-center justify-center rounded-xl transition hover:scale-110 hover:bg-surface-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- emoji do servidor (pode ser GIF) */}
                    <img src={customEmojiSrc(e.id)} alt="" className="h-8 w-8 object-contain" loading="lazy" draggable={false} />
                  </button>
                ))}
              </div>
            </>
          )}
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-faint">Pinguins do TalkBro</p>
          <div className="grid grid-cols-6 gap-1">
            {TB_EMOJIS.map((e) => (
              <button
                key={e.code}
                type="button"
                onClick={() => insertAtCursor(`:${e.code}:`)}
                title={`:${e.code}:`}
                aria-label={e.label}
                className="flex h-11 w-11 items-center justify-center rounded-xl transition hover:scale-110 hover:bg-surface-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- emoji local */}
                <img src={tbEmojiSrc(e.code)} alt="" className="h-9 w-9" loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
          <p className="mb-2 mt-3 text-[11px] font-bold uppercase tracking-wide text-faint">Clássicos</p>
          <div className="grid grid-cols-8 gap-1">
            {UNICODE_EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => insertAtCursor(e)} className="rounded-lg p-1 text-xl transition hover:bg-surface-2">
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-3xl border border-line bg-surface-2 shadow-sm focus-within:border-accent/60 focus-within:shadow-[0_0_0_4px_var(--tb-accent-glow)]">
        {props.replyingTo && (
          <div className="flex items-center justify-between rounded-t-3xl border-b border-line bg-surface-3/50 px-4 py-1.5 text-xs text-muted">
            <span>
              Respondendo a <strong className="text-fg">{props.replyingTo.name}</strong>
            </span>
            <button onClick={props.onCancelReply} aria-label="Cancelar resposta" className="rounded p-0.5 hover:text-fg">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2 border-b border-line p-2">
            {files.map((f, i) => (
              <li key={i} className="flex max-w-[220px] items-center gap-2 rounded-lg bg-surface-3 px-2 py-1.5 text-xs">
                <FileText className="h-4 w-4 shrink-0 text-accent" />
                <span className="truncate">{f.name}</span>
                <button
                  onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                  aria-label={`Remover ${f.name}`}
                  className="text-faint hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-end gap-1 p-1.5">
          {props.canAttach && (
            <>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-full p-2 text-muted transition hover:bg-surface-3 hover:text-fg"
                aria-label="Anexar arquivos"
                title="Anexar arquivos (até 25 MB)"
              >
                <Paperclip className="h-5 w-5" />
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                accept={ALLOWED_FILE_TYPES.join(",")}
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </>
          )}
          <textarea
            ref={textareaRef}
            value={text}
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={props.placeholder}
            aria-label={props.placeholder}
            onChange={(e) => {
              setText(e.target.value);
              detectMention(e.target.value, e.target.selectionStart);
              if (e.target.value) props.onTyping();
            }}
            onPaste={(e) => {
              if (props.canAttach && e.clipboardData.files.length) {
                e.preventDefault();
                addFiles(e.clipboardData.files);
              }
            }}
            onKeyDown={(e) => {
              if (mention && suggestions.length) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionIndex((i) => (i + 1) % suggestions.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  applyMention(suggestions[mentionIndex]!);
                  return;
                }
                if (e.key === "Escape") {
                  setMention(null);
                  return;
                }
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape" && props.replyingTo) {
                props.onCancelReply();
              }
            }}
            className="max-h-60 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] text-fg placeholder:text-faint focus:outline-none"
          />
          <button
            type="button"
            data-emoji-toggle
            onClick={() => setEmojiOpen((o) => !o)}
            className={cn("rounded-full p-2 transition hover:bg-surface-3 hover:text-fg", emojiOpen ? "text-accent" : "text-muted")}
            aria-label="Emojis"
            aria-expanded={emojiOpen}
            title="Emojis"
          >
            <Smile className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!text.trim() && !files.length}
            className="rounded-full bg-gradient-to-br from-accent to-accent-strong p-2.5 text-white shadow-glow transition hover:brightness-110 disabled:bg-none disabled:bg-transparent disabled:text-faint disabled:shadow-none"
            aria-label="Enviar mensagem"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
