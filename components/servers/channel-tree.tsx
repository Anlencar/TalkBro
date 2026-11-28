"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { VoiceParticipants } from "@/components/voice/voice-participants";
import type { Channel } from "@/types/models";
import { CategoryHeader } from "./channel-creation";
import { ChannelLink } from "./channel-link";

export interface ChannelGroup {
  /** null = canais sem categoria */
  name: string | null;
  categoryId: string | null;
  channels: Channel[];
}

/** Lista de canais da barra lateral, com categorias recolhíveis e criação rápida. */
export function ChannelTree({
  serverId,
  groups,
  unread,
  canManage,
}: {
  serverId: string;
  groups: ChannelGroup[];
  unread: string[];
  canManage: boolean;
}) {
  const pathname = usePathname();
  const storageKey = `talkbro:collapsed:${serverId}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const unreadSet = new Set(unread);
  const categoryNames = groups.map((g) => g.name).filter((n): n is string => !!n);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setCollapsed(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* sem armazenamento local: tudo aberto */
    }
  }, [storageKey]);

  const toggle = (name: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      try {
        localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        /* ignora */
      }
      return next;
    });

  const visible = groups.filter((g) => g.channels.length > 0 || g.name);
  if (visible.length === 0) return <p className="px-2 text-xs text-muted">Nenhum canal visível para você.</p>;

  return (
    <>
      {visible.map((g) => {
        const isCollapsed = !!g.name && collapsed.has(g.name);
        // Recolhida: continua mostrando o canal aberto e os não lidos, como no Discord
        const shown = isCollapsed ? g.channels.filter((c) => unreadSet.has(c.id) || pathname.endsWith(`/channels/${c.id}`)) : g.channels;
        return (
          <div key={g.name ?? "sem-categoria"}>
            {g.name && (
              <CategoryHeader
                serverId={serverId}
                name={g.name}
                categoryId={g.categoryId}
                categories={categoryNames}
                canManage={canManage}
                collapsed={isCollapsed}
                onToggle={() => toggle(g.name!)}
              />
            )}
            <ul className="space-y-0.5">
              {shown.map((c) => (
                <li key={c.id}>
                  <ChannelLink serverId={serverId} channel={c} unread={unreadSet.has(c.id)} />
                  {c.type !== "text" && <VoiceParticipants channelId={c.id} />}
                </li>
              ))}
              {!isCollapsed && g.name && g.channels.length === 0 && (
                <li className="px-3 py-1 text-xs italic text-faint">Categoria vazia</li>
              )}
            </ul>
          </div>
        );
      })}
    </>
  );
}
