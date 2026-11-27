"use client";

import Link from "next/link";
import { Headphones, HeadphoneOff, Mic, MicOff, PhoneOff, Signal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVoice, useVoiceEngine } from "./voice-provider";

/** Painel fixo de "conectado na sala" — aparece em qualquer página. */
export function VoiceDock() {
  const engine = useVoiceEngine();
  const { room } = useVoice();
  if (!room || !engine) return null;

  const connecting = room.status === "joining";
  const iconBtn = "rounded-lg p-2 transition hover:bg-surface-3";

  return (
    <div className="mx-2 mb-2 rounded-2xl border border-success/30 bg-success/10 p-2.5 animate-slide-up">
      <div className="flex items-center gap-2">
        <Signal className={cn("h-4 w-4 shrink-0", connecting ? "animate-pulse text-warning" : "text-success")} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-xs font-bold", connecting ? "text-warning" : "text-success")}>
            {connecting ? "Conectando…" : "Voz conectada"}
          </p>
          <Link
            href={`/servers/${room.serverId}/channels/${room.channelId}`}
            className="block truncate text-xs text-muted hover:text-fg hover:underline"
          >
            {room.channelName}
          </Link>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <div className="flex">
          <button
            type="button"
            onClick={() => void engine.toggleMute()}
            disabled={!room.canSpeak || connecting}
            className={cn(iconBtn, room.muted ? "text-danger" : "text-fg", "disabled:opacity-40")}
            aria-label={room.muted ? "Ligar microfone" : "Desligar microfone"}
            title={room.muted ? "Ligar microfone" : "Desligar microfone"}
          >
            {room.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => void engine.toggleDeafen()}
            disabled={connecting}
            className={cn(iconBtn, room.deafened ? "text-danger" : "text-fg", "disabled:opacity-40")}
            aria-label={room.deafened ? "Voltar a ouvir" : "Ensurdecer"}
            title={room.deafened ? "Voltar a ouvir" : "Ensurdecer"}
          >
            {room.deafened ? <HeadphoneOff className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void engine.leave()}
          className="flex items-center gap-1.5 rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110"
          aria-label="Sair da sala"
        >
          <PhoneOff className="h-3.5 w-3.5" /> Sair
        </button>
      </div>
    </div>
  );
}
