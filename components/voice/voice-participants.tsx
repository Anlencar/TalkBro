"use client";

import { MicOff, Video } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useVoice, useVoiceWatch } from "./voice-provider";

/** Mantém a presença das salas de voz do servidor atualizada na barra lateral. */
export function VoiceWatch({ channelIds }: { channelIds: string[] }) {
  useVoiceWatch(channelIds);
  return null;
}

/** Lista quem está na call, logo abaixo do canal de voz. */
export function VoiceParticipants({ channelId }: { channelId: string }) {
  const { presence, room } = useVoice();
  const list = presence[channelId] ?? [];
  if (!list.length) return null;
  const inThisRoom = room?.channelId === channelId;

  return (
    <ul className="mb-1 ml-7 mt-0.5 space-y-0.5" aria-label="Pessoas na sala">
      {list.map((p) => {
        const isMe = inThisRoom && p.sessionId === room?.sessionId;
        const speaking = inThisRoom && !p.muted && (isMe ? room?.speaking.me : room?.speaking[p.sessionId]);
        return (
          <li key={p.sessionId} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] text-muted">
            <span className={cn("rounded-full transition", speaking && "ring-2 ring-success ring-offset-1 ring-offset-surface")}>
              <Avatar src={p.avatarUrl} alt="" size={22} />
            </span>
            <span className={cn("min-w-0 flex-1 truncate", speaking && "text-fg")}>{p.name}</span>
            {p.video && <Video className="h-3.5 w-3.5 text-accent" aria-label="Câmera ligada" />}
            {p.muted && <MicOff className="h-3.5 w-3.5 text-danger" aria-label="Microfone desligado" />}
          </li>
        );
      })}
    </ul>
  );
}
