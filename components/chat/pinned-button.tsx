"use client";

import { useState } from "react";
import { Loader2, Pin } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Modal } from "@/components/ui/modal";
import { formatDateTime } from "@/lib/chat/format";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

interface PinnedRow {
  id: string;
  content: string;
  created_at: string;
  pinned_at: string;
  author: { username: string; display_name: string | null; avatar_url: string | null } | null;
}

export function PinnedButton({ channelId }: { channelId: string }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PinnedRow[] | null>(null);

  const load = async () => {
    setOpen(true);
    setRows(null);
    const { data } = await getSupabaseBrowserClient()
      .from("messages")
      .select("id, content, created_at, pinned_at, author:profiles!messages_author_id_fkey(username, display_name, avatar_url)")
      .eq("channel_id", channelId)
      .not("pinned_at", "is", null)
      .order("pinned_at", { ascending: false })
      .limit(50);
    setRows((data as unknown as PinnedRow[]) ?? []);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void load()}
        className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg"
        aria-label="Mensagens fixadas"
        title="Mensagens fixadas"
      >
        <Pin className="h-5 w-5" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Mensagens fixadas">
        {rows === null ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-faint" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Nenhuma mensagem fixada neste canal ainda.</p>
        ) : (
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id}>
                <a
                  href={`#msg-${r.id}`}
                  onClick={() => setOpen(false)}
                  className="flex gap-3 rounded-xl border border-line bg-surface-2 p-3 hover:border-accent/50"
                >
                  <Avatar src={r.author?.avatar_url} alt="" size={32} />
                  <div className="min-w-0">
                    <p className="text-sm">
                      <strong>{r.author?.display_name || r.author?.username || "Usuário"}</strong>{" "}
                      <span className="text-xs text-faint">{formatDateTime(r.created_at)}</span>
                    </p>
                    <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted">
                      {r.content.replace(/<@[0-9a-fA-F-]{36}>/g, "@menção") || "Anexo"}
                    </p>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}
