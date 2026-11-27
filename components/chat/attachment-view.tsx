"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { formatBytes } from "@/lib/chat/format";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ChatAttachment } from "@/types/chat";

// Cache de URLs assinadas (bucket privado) para não pedir de novo a cada render
const cache = new Map<string, { url: string; expires: number }>();
const TTL = 60 * 60; // 1 hora

async function signedUrl(path: string): Promise<string | null> {
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now() + 60_000) return hit.url;
  const { data } = await getSupabaseBrowserClient().storage.from("attachments").createSignedUrl(path, TTL);
  if (!data?.signedUrl) return null;
  cache.set(path, { url: data.signedUrl, expires: Date.now() + TTL * 1000 });
  return data.signedUrl;
}

function useSignedUrl(path: string) {
  const [url, setUrl] = useState<string | null | undefined>(() => cache.get(path)?.url);
  useEffect(() => {
    let alive = true;
    void signedUrl(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path]);
  return url;
}

export function AttachmentView({ attachment }: { attachment: ChatAttachment }) {
  const url = useSignedUrl(attachment.storage_path);
  const type = attachment.content_type;

  if (type.startsWith("image/")) {
    const ratio = attachment.width && attachment.height ? attachment.width / attachment.height : 4 / 3;
    return (
      <a
        href={url ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        className="block max-w-sm overflow-hidden rounded-xl border border-line bg-surface-2"
        style={{ aspectRatio: String(ratio) }}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária do Storage
          <img src={url} alt={attachment.file_name} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="skeleton h-full w-full" />
        )}
      </a>
    );
  }

  if (type.startsWith("video/") && url) {
    return <video src={url} controls preload="metadata" className="max-h-80 max-w-sm rounded-xl border border-line" />;
  }

  if (type.startsWith("audio/") && url) {
    return <audio src={url} controls preload="metadata" className="w-full max-w-sm" />;
  }

  return (
    <div className="flex max-w-sm items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
      <FileText className="h-8 w-8 shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg">{attachment.file_name}</p>
        <p className="text-xs text-muted">{formatBytes(attachment.size_bytes)}</p>
      </div>
      {url ? (
        <a
          href={url}
          download={attachment.file_name}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg p-2 text-muted hover:bg-surface-3 hover:text-fg"
          aria-label={`Baixar ${attachment.file_name}`}
        >
          <Download className="h-4 w-4" />
        </a>
      ) : (
        <Loader2 className="h-4 w-4 animate-spin text-faint" />
      )}
    </div>
  );
}
