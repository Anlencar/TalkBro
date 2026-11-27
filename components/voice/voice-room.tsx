"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Mic, MicOff, PhoneOff, PhoneIncoming, Video, VideoOff, Volume2, WifiOff } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MAX_MESH_PARTICIPANTS, useVoiceRoom, type PeerState } from "@/hooks/use-voice-room";
import { cn } from "@/lib/utils";

interface VoiceRoomProps {
  channelId: string;
  channelName: string;
  type: "voice" | "video";
  me: { id: string; name: string; avatarUrl: string | null };
  canSpeak: boolean;
  canVideo: boolean;
}

const STATE_LABEL: Partial<Record<PeerState, string>> = {
  new: "Conectando…",
  connecting: "Conectando…",
  disconnected: "Conexão instável…",
  failed: "Falha na conexão",
};

export function VoiceRoom({ channelId, channelName, type, me, canSpeak, canVideo }: VoiceRoomProps) {
  const stableMe = useMemo(() => me, [me.id, me.name, me.avatarUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  const room = useVoiceRoom({ channelId, me: stableMe, allowVideo: type === "video" && canVideo, canSpeak });
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const joined = room.status === "connected";
  const anyFailed = room.peers.some((p) => p.state === "failed");

  // ---------------------------------------------------------------
  // Antes de entrar
  // ---------------------------------------------------------------
  if (!joined) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-6 p-6 text-center animate-fade-in">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-accent/15 text-accent">
          {type === "video" ? <Video className="h-10 w-10" /> : <Volume2 className="h-10 w-10" />}
        </div>
        <div>
          <h2 className="font-display text-2xl font-extrabold">{channelName}</h2>
          <p className="mt-1 text-sm text-muted">
            {room.lobby.length === 0
              ? "Ninguém na sala ainda. Entre e chame a galera!"
              : `${room.lobby.length} ${room.lobby.length === 1 ? "pessoa conectada" : "pessoas conectadas"}`}
          </p>
        </div>

        {room.lobby.length > 0 && (
          <ul className="flex flex-wrap justify-center gap-3">
            {room.lobby.map((p) => (
              <li key={p.sessionId} className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5">
                <Avatar src={p.avatarUrl} alt="" size={24} />
                <span className="text-sm">{p.name}</span>
                {p.muted && <MicOff className="h-3.5 w-3.5 text-danger" aria-label="Microfone desligado" />}
              </li>
            ))}
          </ul>
        )}

        {room.error && <p className="max-w-sm rounded-xl bg-danger/10 px-4 py-2.5 text-sm text-danger">{room.error}</p>}

        <Button size="lg" onClick={() => void room.join()} loading={room.status === "joining"}>
          <PhoneIncoming className="h-5 w-5" /> Entrar na sala
        </Button>
        {!canSpeak && <p className="text-xs text-muted">Você vai entrar só para ouvir (sem permissão para falar).</p>}
        <p className="max-w-sm text-xs text-faint">
          O navegador vai pedir permissão para usar o microfone. Salas com até {MAX_MESH_PARTICIPANTS} pessoas.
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
      muted: room.muted,
      video: room.videoOn,
      stream: room.localStream,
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
      stream: p.stream,
      speaking: !!room.speaking[p.sessionId] && !p.muted,
      state: p.state,
      isMe: false,
    })),
  ];

  const cols = tiles.length <= 1 ? "grid-cols-1" : tiles.length <= 4 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {(room.error || (anyFailed && !room.hasTurn)) && (
        <div className="flex items-center gap-2 bg-warning/15 px-4 py-2 text-xs text-warning" role="status">
          <WifiOff className="h-4 w-4 shrink-0" />
          {room.error ??
            "Não foi possível conectar com alguém. Algumas redes (empresa, 4G) exigem um servidor TURN — veja docs/ARCHITECTURE.md."}
          {room.error && (
            <button className="ml-auto underline" onClick={room.clearError}>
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
              "relative flex min-h-40 items-center justify-center overflow-hidden rounded-2xl border bg-surface transition-shadow",
              t.speaking ? "border-success shadow-[0_0_0_2px_var(--tb-success),0_0_24px_rgba(34,197,94,0.35)]" : "border-line",
            )}
          >
            {t.video && t.stream?.getVideoTracks().length ? (
              <VideoEl stream={t.stream} mirrored={t.isMe} />
            ) : (
              <div className={cn("rounded-full transition", t.speaking && "ring-4 ring-success/70")}>
                <Avatar src={t.avatarUrl} alt="" size={88} />
              </div>
            )}

            <div className="absolute inset-x-2 bottom-2 flex items-center gap-2">
              <span className="flex min-w-0 items-center gap-1.5 rounded-lg bg-black/60 px-2 py-1 text-xs font-medium text-white">
                {t.muted ? <MicOff className="h-3.5 w-3.5 shrink-0 text-danger" /> : <Mic className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate">{t.name}</span>
              </span>
              {!t.isMe && (
                <label className="ml-auto flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-white" title="Volume (só para você)">
                  <Volume2 className="h-3.5 w-3.5" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={volumes[t.key] ?? 100}
                    onChange={(e) => setVolumes((v) => ({ ...v, [t.key]: Number(e.target.value) }))}
                    className="h-1 w-16 accent-[var(--tb-accent)]"
                    aria-label={`Volume de ${t.name}`}
                  />
                </label>
              )}
            </div>

            {!t.isMe && t.state !== "connected" && STATE_LABEL[t.state] && (
              <span className="absolute left-2 top-2 flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-[11px] text-white">
                {t.state === "failed" ? <WifiOff className="h-3 w-3 text-danger" /> : <Loader2 className="h-3 w-3 animate-spin" />}
                {STATE_LABEL[t.state]}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Áudio dos outros participantes (fora da tela) */}
      {room.peers.map((p) => (
        <AudioEl key={p.sessionId} stream={p.stream} volume={(volumes[p.sessionId] ?? 100) / 100} />
      ))}

      {/* Controles */}
      <div className="flex shrink-0 items-center justify-center gap-3 border-t border-line bg-surface/80 p-3 backdrop-blur">
        <button
          type="button"
          onClick={() => void room.toggleMute()}
          disabled={!canSpeak}
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-full transition disabled:opacity-40",
            room.muted ? "bg-danger text-white hover:brightness-110" : "bg-surface-2 text-fg hover:bg-surface-3",
          )}
          aria-pressed={room.muted}
          aria-label={room.muted ? "Ligar microfone" : "Desligar microfone"}
          title={canSpeak ? (room.muted ? "Ligar microfone" : "Desligar microfone") : "Sem permissão para falar"}
        >
          {room.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>

        {type === "video" && (
          <button
            type="button"
            onClick={() => void room.toggleVideo()}
            disabled={!canVideo}
            className={cn(
              "flex h-12 w-12 items-center justify-center rounded-full transition disabled:opacity-40",
              room.videoOn ? "bg-accent text-white hover:bg-accent-strong" : "bg-surface-2 text-fg hover:bg-surface-3",
            )}
            aria-pressed={room.videoOn}
            aria-label={room.videoOn ? "Desligar câmera" : "Ligar câmera"}
            title={canVideo ? (room.videoOn ? "Desligar câmera" : "Ligar câmera") : "Sem permissão de vídeo"}
          >
            {room.videoOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>
        )}

        <button
          type="button"
          onClick={() => void room.leave()}
          className="flex h-12 items-center gap-2 rounded-full bg-danger px-5 font-semibold text-white transition hover:brightness-110"
          aria-label="Sair da sala"
        >
          <PhoneOff className="h-5 w-5" /> <span className="hidden sm:inline">Sair</span>
        </button>
      </div>
    </div>
  );
}

function AudioEl({ stream, volume }: { stream: MediaStream | null; volume: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
      void ref.current.play().catch(() => undefined);
    }
  }, [stream]);
  useEffect(() => {
    if (ref.current) ref.current.volume = Math.max(0, Math.min(1, volume));
  }, [volume]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

function VideoEl({ stream, mirrored }: { stream: MediaStream; mirrored: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
      void ref.current.play().catch(() => undefined);
    }
  }, [stream]);
  // O próprio vídeo fica sem som (evita eco) e espelhado
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={cn("h-full w-full object-cover", mirrored && "-scale-x-100")}
    />
  );
}
