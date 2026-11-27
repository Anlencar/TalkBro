"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, PhoneOff, Video } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useVoice, useVoiceEngine, useVoiceWatch } from "./voice-provider";
import { VoiceRoom } from "./voice-room";

type Me = { id: string; name: string; avatarUrl: string | null };

const roomId = (conversationId: string) => `dm:${conversationId}`;

async function ring(conversationId: string) {
  const { error } = await getSupabaseBrowserClient().rpc("ring_dm_call", { p_conversation: conversationId });
  return error;
}

/** Botões de ligar (voz / vídeo) no topo da conversa privada. */
export function DmCallButtons({ conversationId, peerName }: { conversationId: string; peerName: string }) {
  const engine = useVoiceEngine();
  const toast = useToast();
  const { room, presence } = useVoice();
  const id = roomId(conversationId);
  useVoiceWatch([id]);
  const inCall = room?.channelId === id;
  const someoneThere = (presence[id]?.length ?? 0) > 0;

  const start = async (withVideo: boolean) => {
    if (!engine || inCall) return;
    if (!someoneThere) {
      const err = await ring(conversationId);
      if (err) {
        toast.error("Não foi possível ligar", friendlyError(err));
        return;
      }
    }
    await engine.join({
      channelId: id,
      channelName: peerName,
      serverId: "",
      canSpeak: true,
      allowVideo: true,
      audioKbps: 96,
      href: `/dm/${conversationId}`,
    });
    if (withVideo) await engine.toggleVideo();
  };

  const btn = "rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-40";
  return (
    <div className="ml-auto flex items-center gap-1">
      {inCall ? (
        <button type="button" onClick={() => void engine?.leave()} className={cn(btn, "text-danger hover:text-danger")} title="Desligar">
          <PhoneOff className="h-5 w-5" />
        </button>
      ) : (
        <>
          <button type="button" onClick={() => void start(false)} className={btn} title={someoneThere ? "Entrar na chamada" : "Ligar"} aria-label="Ligar">
            <Phone className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => void start(true)} className={btn} title="Chamada de vídeo" aria-label="Chamada de vídeo">
            <Video className="h-5 w-5" />
          </button>
        </>
      )}
    </div>
  );
}

/** Área da chamada acima do chat: aparece quando alguém está na chamada. */
export function DmCallPanel({ conversationId, peerName, me }: { conversationId: string; peerName: string; me: Me }) {
  const { room, presence } = useVoice();
  const id = roomId(conversationId);
  useVoiceWatch([id]);
  const active = room?.channelId === id || (presence[id]?.length ?? 0) > 0;
  if (!active) return null;
  return (
    <div className="h-[46%] min-h-64 shrink-0 overflow-y-auto border-b border-line bg-gradient-to-b from-surface-2/60 to-transparent">
      <VoiceRoom
        serverId=""
        channelId={id}
        channelName={peerName}
        type="dm"
        me={me}
        canSpeak
        canVideo
        audioKbps={96}
        href={`/dm/${conversationId}`}
        onStart={() => void ring(conversationId)}
      />
    </div>
  );
}

type IncomingCall = { conversation_id: string; from_id: string; from_name: string; from_avatar: string | null };

/** Aviso de chamada recebida (em qualquer página). Escuta o evento disparado por useUserRealtime. */
export function IncomingCallNotice() {
  const [call, setCall] = useState<IncomingCall | null>(null);
  const engine = useVoiceEngine();
  const { room } = useVoice();
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const onCall = (e: Event) => {
      const detail = (e as CustomEvent<IncomingCall>).detail;
      if (!detail?.conversation_id) return;
      setCall(detail);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCall(null), 30_000);
    };
    window.addEventListener("talkbro:call", onCall);
    return () => {
      window.removeEventListener("talkbro:call", onCall);
      clearTimeout(timer.current);
    };
  }, []);

  // Toque simples gerado no navegador (sem arquivo de áudio)
  useEffect(() => {
    if (!call) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const beep = () => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 660;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.65);
    };
    beep();
    const i = setInterval(beep, 1800);
    return () => {
      clearInterval(i);
      void ctx.close().catch(() => undefined);
    };
  }, [call]);

  // Já está na chamada → some o aviso
  useEffect(() => {
    if (call && room?.channelId === roomId(call.conversation_id)) setCall(null);
  }, [call, room?.channelId]);

  if (!call) return null;

  const accept = async () => {
    const c = call;
    setCall(null);
    router.push(`/dm/${c.conversation_id}`);
    await engine?.join({
      channelId: roomId(c.conversation_id),
      channelName: c.from_name,
      serverId: "",
      canSpeak: true,
      allowVideo: true,
      audioKbps: 96,
      href: `/dm/${c.conversation_id}`,
    });
  };

  return (
    <div
      role="alertdialog"
      aria-label={`${call.from_name} está te ligando`}
      className="fixed bottom-4 right-4 z-[60] w-72 rounded-3xl border border-line bg-surface p-4 shadow-2xl animate-slide-up"
    >
      <div className="flex items-center gap-3">
        <span className="animate-pulse rounded-full">
          <Avatar src={call.from_avatar} alt="" size={48} speaking />
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{call.from_name}</p>
          <p className="text-sm text-muted">está te ligando…</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setCall(null)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-danger py-2 text-sm font-semibold text-white hover:brightness-110"
        >
          <PhoneOff className="h-4 w-4" /> Recusar
        </button>
        <button
          type="button"
          onClick={() => void accept()}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-success py-2 text-sm font-semibold text-white hover:brightness-110"
        >
          <Phone className="h-4 w-4" /> Atender
        </button>
      </div>
    </div>
  );
}
