"use client";

import { useEffect, useRef } from "react";
import {
  Headphones,
  HeadphoneOff,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  MonitorUp,
  MonitorX,
  PhoneIncoming,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  WifiOff,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MAX_MESH_PARTICIPANTS, type PeerState } from "@/lib/voice/engine";
import { cn } from "@/lib/utils";
import { useVoice, useVoiceEngine, useVoiceWatch } from "./voice-provider";

interface VoiceRoomProps {
  /** Vazio em chamadas de DM */
  serverId: string;
  /** Id do canal de voz, ou "dm:{conversationId}" para chamadas privadas */
  channelId: string;
  channelName: string;
  type: "voice" | "video" | "dm";
  me: { id: string; name: string; avatarUrl: string | null };
  canSpeak: boolean;
  canVideo: boolean;
  /** Qualidade do áudio (kbps), depende do nível de impulso do servidor */
  audioKbps?: number;
  href?: string;
  /** Chamado ao iniciar uma chamada (DM: toca para a outra pessoa) */
  onStart?: () => void;
}

const STATE_LABEL: Partial<Record<PeerState, string>> = {
  new: "Conectando…",
  connecting: "Conectando…",
  disconnected: "Conexão instável…",
  failed: "Falha na conexão",
};

export function VoiceRoom({
  serverId,
  channelId,
  channelName,
  type,
  me,
  canSpeak,
  canVideo,
  audioKbps,
  href,
  onStart,
}: VoiceRoomProps) {
  useVoiceWatch([channelId]);
  const engine = useVoiceEngine();
  const { presence, room, error } = useVoice();
  const here = presence[channelId] ?? [];
  const inThisRoom = room?.channelId === channelId;
  const joined = inThisRoom && room.status === "connected";
  const joining = inThisRoom && room.status === "joining";

  const join = () => {
    if (type === "dm" && here.length === 0) onStart?.();
    void engine?.join({ channelId, channelName, serverId, canSpeak, allowVideo: canVideo, audioKbps, href });
  };

  // ---------------------------------------------------------------
  // Fora da sala (lobby)
  // ---------------------------------------------------------------
  if (!joined || !room) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-6 p-6 text-center animate-fade-in">
        <div className="flex h-20 w-20 items-center justify-center rounded-[28px] bg-gradient-to-br from-accent to-accent-strong text-white shadow-glow">
          {type === "video" ? <Video className="h-10 w-10" /> : <Volume2 className="h-10 w-10" />}
        </div>
        <div>
          <h2 className="font-display text-2xl font-extrabold">{channelName}</h2>
          <p className="mt-1 text-sm text-muted">
            {here.length === 0
              ? type === "dm"
                ? "Comece uma chamada: a outra pessoa recebe um aviso para atender."
                : "Ninguém na sala ainda. Entre e chame a galera!"
              : `${here.length} ${here.length === 1 ? "pessoa na call" : "pessoas na call"}`}
          </p>
        </div>

        {here.length > 0 && (
          <ul className="flex max-w-lg flex-wrap justify-center gap-2">
            {here.map((p) => (
              <li key={p.sessionId} className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5">
                <Avatar src={p.avatarUrl} alt="" size={24} />
                <span className="text-sm">{p.name}</span>
                {p.muted && <MicOff className="h-3.5 w-3.5 text-danger" aria-label="Microfone desligado" />}
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p className="max-w-sm rounded-xl bg-danger/10 px-4 py-2.5 text-sm text-danger">
            {error}{" "}
            <button className="underline" onClick={() => engine?.clearError()}>
              ok
            </button>
          </p>
        )}

        {room && !inThisRoom && (
          <p className="max-w-sm text-xs text-muted">
            Você está em <strong className="text-fg">{room.channelName}</strong>. Entrar aqui troca de sala.
          </p>
        )}

        <Button size="lg" onClick={join} loading={joining} disabled={!engine}>
          <PhoneIncoming className="h-5 w-5" />{" "}
          {room && !inThisRoom
            ? "Trocar para esta chamada"
            : type === "dm"
              ? here.length
                ? "Atender / entrar"
                : "Ligar"
              : "Entrar na sala"}
        </Button>
        {!canSpeak && <p className="text-xs text-muted">Você vai entrar só para ouvir (sem permissão para falar).</p>}
        <p className="max-w-sm text-xs text-faint">
          Você continua na call enquanto navega pelo TalkBro. Salas com até {MAX_MESH_PARTICIPANTS} pessoas.
        </p>
      </div>
    );
  }

  // ---------------------------------------------------------------
  // Na sala
  // ---------------------------------------------------------------
  const tiles = [
    {
      key: "me",
      name: `${me.name} (você)`,
      avatarUrl: me.avatarUrl,
      muted: room.muted || room.deafened,
      video: room.videoOn || room.screenOn,
      screen: room.screenOn,
      stream: room.localStream,
      trackKey: room.localStream?.getTracks().map((t) => t.id).join(",") ?? "",
      speaking: !!room.speaking.me,
      state: "connected" as PeerState,
      isMe: true,
    },
    ...room.peers.map((p) => ({
      key: p.sessionId,
      name: p.name,
      avatarUrl: p.avatarUrl,
      muted: p.muted,
      video: p.video,
      screen: p.screen,
      stream: p.stream,
      trackKey: p.trackKey,
      speaking: !!room.speaking[p.sessionId] && !p.muted,
      state: p.state,
      isMe: false,
    })),
  ];
  const anyFailed = room.peers.some((p) => p.state === "failed");
  const cols = tiles.length <= 1 ? "grid-cols-1" : tiles.length <= 4 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3";
  const roundBtn = "flex h-12 w-12 items-center justify-center rounded-full transition disabled:opacity-40";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {(error || (anyFailed && !room.hasTurn)) && (
        <div className="flex items-center gap-2 bg-warning/15 px-4 py-2 text-xs text-warning" role="status">
          <WifiOff className="h-4 w-4 shrink-0" />
          {error ?? "Não foi possível conectar com alguém. Algumas redes (empresa, 4G) exigem um servidor TURN."}
          {error && (
            <button className="ml-auto underline" onClick={() => engine?.clearError()}>
              Ok
            </button>
          )}
        </div>
      )}

      <div className={cn("grid min-h-0 flex-1 auto-rows-fr gap-3 overflow-y-auto p-4", cols)}>
        {tiles.map((t) => (
          <div
            key={t.key}
            className={cn(
              "relative flex min-h-40 items-center justify-center overflow-hidden rounded-3xl border bg-gradient-to-br from-surface to-surface-2 transition-shadow",
              t.speaking ? "border-success shadow-[0_0_0_2px_var(--tb-success),0_0_28px_rgba(34,197,94,0.35)]" : "border-line",
            )}
          >
            {t.video && t.stream?.getVideoTracks().length ? (
              <VideoEl stream={t.stream} trackKey={t.trackKey} mirrored={t.isMe && !t.screen} contain={t.screen} />
            ) : (
              <Avatar src={t.avatarUrl} alt="" size={88} speaking={t.speaking} />
            )}

            <div className="absolute inset-x-2 bottom-2 flex items-center gap-2">
              <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
                {t.muted ? <MicOff className="h-3.5 w-3.5 shrink-0 text-danger" /> : <Mic className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate">{t.name}</span>
              </span>
              {!t.isMe && (
                <label className="ml-auto flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-white backdrop-blur" title="Volume (só para você)">
                  <Volume2 className="h-3.5 w-3.5" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={room.volumes[t.key] ?? 100}
                    onChange={(e) => engine?.setVolume(t.key, Number(e.target.value))}
                    className="h-1 w-16 accent-[var(--tb-accent)]"
                    aria-label={`Volume de ${t.name}`}
                  />
                </label>
              )}
            </div>

            {t.screen && (
              <button
                type="button"
                onClick={(e) => void e.currentTarget.parentElement?.requestFullscreen?.().catch(() => undefined)}
                className="absolute right-2 top-2 rounded-full bg-black/60 p-2 text-white backdrop-blur hover:bg-black/80"
                aria-label="Tela cheia"
                title="Tela cheia"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            )}

            {!t.isMe && t.state !== "connected" && STATE_LABEL[t.state] && (
              <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white">
                {t.state === "failed" ? <WifiOff className="h-3 w-3 text-danger" /> : <Loader2 className="h-3 w-3 animate-spin" />}
                {STATE_LABEL[t.state]}
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="flex shrink-0 items-center justify-center gap-3 p-4">
        <div className="flex items-center gap-3 rounded-full border border-line bg-surface/90 p-2 shadow-xl backdrop-blur">
          <button
            type="button"
            onClick={() => void engine?.toggleMute()}
            disabled={!room.canSpeak}
            className={cn(roundBtn, room.muted ? "bg-danger text-white" : "bg-surface-2 text-fg hover:bg-surface-3")}
            aria-pressed={room.muted}
            aria-label={room.muted ? "Ligar microfone" : "Desligar microfone"}
            title={room.canSpeak ? (room.muted ? "Ligar microfone" : "Desligar microfone") : "Sem permissão para falar"}
          >
            {room.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => void engine?.toggleDeafen()}
            className={cn(roundBtn, room.deafened ? "bg-danger text-white" : "bg-surface-2 text-fg hover:bg-surface-3")}
            aria-pressed={room.deafened}
            aria-label={room.deafened ? "Voltar a ouvir" : "Ensurdecer"}
            title={room.deafened ? "Voltar a ouvir" : "Ensurdecer"}
          >
            {room.deafened ? <HeadphoneOff className="h-5 w-5" /> : <Headphones className="h-5 w-5" />}
          </button>
          {(
            <button
              type="button"
              onClick={() => void engine?.toggleVideo()}
              disabled={!room.allowVideo}
              className={cn(roundBtn, room.videoOn ? "bg-accent text-white" : "bg-surface-2 text-fg hover:bg-surface-3")}
              aria-pressed={room.videoOn}
              aria-label={room.videoOn ? "Desligar câmera" : "Ligar câmera"}
              title={room.allowVideo ? (room.videoOn ? "Desligar câmera" : "Ligar câmera") : "Sem permissão de vídeo"}
            >
              {room.videoOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>
          )}
          {typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && (
            <button
              type="button"
              onClick={() => void engine?.toggleScreen()}
              disabled={!room.allowVideo}
              className={cn(roundBtn, room.screenOn ? "bg-accent text-white" : "bg-surface-2 text-fg hover:bg-surface-3")}
              aria-pressed={room.screenOn}
              aria-label={room.screenOn ? "Parar de compartilhar a tela" : "Compartilhar tela"}
              title={room.allowVideo ? (room.screenOn ? "Parar de compartilhar" : "Compartilhar tela") : "Sem permissão de vídeo"}
            >
              {room.screenOn ? <MonitorX className="h-5 w-5" /> : <MonitorUp className="h-5 w-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => void engine?.leave()}
            className="flex h-12 items-center gap-2 rounded-full bg-danger px-5 font-semibold text-white transition hover:brightness-110"
            aria-label="Sair da sala"
          >
            <PhoneOff className="h-5 w-5" /> <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function VideoEl({
  stream,
  trackKey,
  mirrored,
  contain,
}: {
  stream: MediaStream;
  trackKey: string;
  mirrored: boolean;
  contain?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream(stream.getVideoTracks());
    void el.play().catch(() => undefined);
  }, [stream, trackKey]);
  // Sem som (o áudio toca pelo motor de voz) e espelhado para a própria câmera
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted className={cn("h-full w-full bg-black", contain ? "object-contain" : "object-cover", mirrored && "-scale-x-100")}
    />
  );
}
