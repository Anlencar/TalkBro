"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Sala de voz/vídeo em malha (mesh) WebRTC.
 *
 * - Sinalização: Broadcast privado no tópico voice:{channelId}
 *   (autorizado no banco por has_channel_permission(..., 'connect_voice')).
 * - Quem está na sala: Presence no mesmo tópico (chave = sessão).
 * - Negociação: padrão "perfect negotiation" (lida com ofertas simultâneas).
 */

export type RoomStatus = "idle" | "joining" | "connected" | "error";
export type PeerState = "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed";

export interface Participant {
  sessionId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  muted: boolean;
  video: boolean;
}

export interface RemotePeer extends Participant {
  stream: MediaStream | null;
  state: PeerState;
}

// "type" (e não "interface") para ser compatível com o tipo indexado do Presence
type PresenceMeta = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  muted: boolean;
  video: boolean;
  joinedAt: number;
};

interface Signal {
  from: string;
  to: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  stream: MediaStream;
}

export const MAX_MESH_PARTICIPANTS = 8;

export function useVoiceRoom(opts: {
  channelId: string;
  me: { id: string; name: string; avatarUrl: string | null };
  allowVideo: boolean;
  canSpeak: boolean;
}) {
  const { channelId, me, allowVideo, canSpeak } = opts;
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const sessionId = useMemo(() => crypto.randomUUID(), []);

  const [status, setStatus] = useState<RoomStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<Participant[]>([]); // quem está na sala (mesmo antes de entrar)
  const [peers, setPeers] = useState<Record<string, RemotePeer>>({});
  const [muted, setMuted] = useState(!canSpeak);
  const [videoOn, setVideoOn] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
  const [hasTurn, setHasTurn] = useState(true);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const peersRef = useRef(new Map<string, PeerEntry>());
  const localRef = useRef<MediaStream | null>(null);
  const iceRef = useRef<RTCIceServer[]>([]);
  const joinedRef = useRef(false);
  const stateRef = useRef({ muted, videoOn });
  stateRef.current = { muted, videoOn };
  const metaRef = useRef(new Map<string, Participant>());
  // Guardado em ref para não recriar a assinatura do canal a cada render
  const meRef = useRef(me);
  meRef.current = me;

  const updatePeer = useCallback((sid: string, patch: Partial<RemotePeer>) => {
    setPeers((prev) => {
      const meta = metaRef.current.get(sid);
      const cur = prev[sid] ?? (meta ? { ...meta, stream: null, state: "new" as PeerState } : undefined);
      if (!cur) return prev;
      return { ...prev, [sid]: { ...cur, ...patch } };
    });
  }, []);

  const sendSignal = useCallback((s: Omit<Signal, "from">) => {
    void channelRef.current?.send({ type: "broadcast", event: "signal", payload: { ...s, from: sessionId } });
  }, [sessionId]);

  const closePeer = useCallback((sid: string) => {
    const entry = peersRef.current.get(sid);
    if (entry) {
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onnegotiationneeded = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
      peersRef.current.delete(sid);
    }
    setPeers((prev) => {
      if (!(sid in prev)) return prev;
      const next = { ...prev };
      delete next[sid];
      return next;
    });
  }, []);

  const createPeer = useCallback(
    (sid: string) => {
      const existing = peersRef.current.get(sid);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceRef.current });
      const entry: PeerEntry = {
        pc,
        polite: sessionId > sid, // um lado educado e outro não → resolve colisões
        makingOffer: false,
        ignoreOffer: false,
        stream: new MediaStream(),
      };
      peersRef.current.set(sid, entry);

      const local = localRef.current;
      local?.getTracks().forEach((t) => pc.addTrack(t, local));

      pc.onnegotiationneeded = async () => {
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription) sendSignal({ to: sid, description: pc.localDescription.toJSON() });
        } catch {
          /* uma nova negociação será disparada */
        } finally {
          entry.makingOffer = false;
        }
      };
      pc.onicecandidate = ({ candidate }) => {
        if (candidate) sendSignal({ to: sid, candidate: candidate.toJSON() });
      };
      pc.ontrack = ({ track }) => {
        entry.stream.addTrack(track);
        track.onended = () => entry.stream.removeTrack(track);
        updatePeer(sid, { stream: new MediaStream(entry.stream.getTracks()) });
      };
      pc.onconnectionstatechange = () => {
        updatePeer(sid, { state: pc.connectionState as PeerState });
        if (pc.connectionState === "failed") pc.restartIce();
      };

      updatePeer(sid, { state: "connecting" });
      return entry;
    },
    [sessionId, sendSignal, updatePeer],
  );

  const handleSignal = useCallback(
    async (s: Signal) => {
      if (s.to !== sessionId || !joinedRef.current) return;
      const entry = peersRef.current.get(s.from) ?? createPeer(s.from);
      const pc = entry.pc;
      try {
        if (s.description) {
          const collision = s.description.type === "offer" && (entry.makingOffer || pc.signalingState !== "stable");
          entry.ignoreOffer = !entry.polite && collision;
          if (entry.ignoreOffer) return;
          await pc.setRemoteDescription(s.description);
          if (s.description.type === "offer") {
            await pc.setLocalDescription();
            if (pc.localDescription) sendSignal({ to: s.from, description: pc.localDescription.toJSON() });
          }
        } else if (s.candidate) {
          try {
            await pc.addIceCandidate(s.candidate);
          } catch (e) {
            if (!entry.ignoreOffer) throw e;
          }
        }
      } catch {
        updatePeer(s.from, { state: "failed" });
      }
    },
    [sessionId, createPeer, sendSignal, updatePeer],
  );

  const trackPresence = useCallback(async () => {
    const cur = meRef.current;
    const meta: PresenceMeta = {
      userId: cur.id,
      name: cur.name,
      avatarUrl: cur.avatarUrl,
      muted: stateRef.current.muted,
      video: stateRef.current.videoOn,
      joinedAt: Date.now(),
    };
    await channelRef.current?.track(meta);
  }, []);

  // ---------------------------------------------------------------
  // Assinatura do tópico (presença visível antes mesmo de entrar)
  // ---------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const channel = supabase.channel(`voice:${channelId}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: sessionId } },
    });
    channelRef.current = channel;

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<PresenceMeta>();
      const list: Participant[] = [];
      metaRef.current.clear();
      for (const [sid, metas] of Object.entries(state)) {
        const m = metas[0];
        if (!m) continue;
        const p: Participant = { sessionId: sid, userId: m.userId, name: m.name, avatarUrl: m.avatarUrl, muted: m.muted, video: m.video };
        metaRef.current.set(sid, p);
        list.push(p);
      }
      setLobby(list);

      if (!joinedRef.current) return;
      // Atualiza metadados e conecta com quem chegou; fecha quem saiu
      setPeers((prev) => {
        const next: Record<string, RemotePeer> = {};
        for (const p of list) {
          if (p.sessionId === sessionId) continue;
          next[p.sessionId] = { ...(prev[p.sessionId] ?? { stream: null, state: "new" }), ...p };
        }
        return next;
      });
      for (const p of list) {
        // O lado "não educado" inicia; o outro responde quando receber a oferta
        if (p.sessionId !== sessionId && sessionId < p.sessionId) createPeer(p.sessionId);
      }
      for (const sid of [...peersRef.current.keys()]) {
        if (!metaRef.current.has(sid)) closePeer(sid);
      }
    });

    channel.on("broadcast", { event: "signal" }, (msg) => void handleSignal(msg.payload as Signal));

    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel.subscribe((s) => {
        if (s === "CHANNEL_ERROR" && !cancelled) {
          setError("Sem permissão para conectar a este canal, ou conexão recusada.");
        }
        if (s === "SUBSCRIBED" && joinedRef.current) void trackPresence();
      });
    })();

    return () => {
      cancelled = true;
      joinedRef.current = false;
      for (const sid of [...peersRef.current.keys()]) closePeer(sid);
      localRef.current?.getTracks().forEach((t) => t.stop());
      localRef.current = null;
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [supabase, channelId, sessionId, createPeer, closePeer, handleSignal, trackPresence]);

  // ---------------------------------------------------------------
  // Detecção de fala (local e remota)
  // ---------------------------------------------------------------
  useEffect(() => {
    if (status !== "connected") return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const analysers = new Map<string, { an: AnalyserNode; src: MediaStreamAudioSourceNode }>();
    const buf = new Uint8Array(512);

    const attach = (key: string, stream: MediaStream | null) => {
      if (!stream || !stream.getAudioTracks().length || analysers.has(key)) return;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an); // não conecta ao destino: só mede, não toca
      analysers.set(key, { an, src });
    };
    attach("me", localRef.current);
    for (const [sid, p] of Object.entries(peers)) attach(sid, p.stream);

    const timer = setInterval(() => {
      const next: Record<string, boolean> = {};
      for (const [key, { an }] of analysers) {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        const rms = Math.sqrt(sum / buf.length);
        next[key] = rms > 6;
      }
      if (stateRef.current.muted) next.me = false;
      setSpeaking((prev) => (shallowEqual(prev, next) ? prev : next));
    }, 150);

    return () => {
      clearInterval(timer);
      for (const { src } of analysers.values()) src.disconnect();
      void ctx.close();
    };
    // Recria os analisadores quando os streams mudam
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, localStream, Object.values(peers).map((p) => p.stream?.id ?? "").join(",")]);

  // ---------------------------------------------------------------
  // Ações
  // ---------------------------------------------------------------
  const join = useCallback(async () => {
    if (joinedRef.current) return;
    setError(null);
    setStatus("joining");
    try {
      const res = await fetch("/api/ice", { cache: "no-store" });
      if (!res.ok) throw new Error("ice");
      const ice = (await res.json()) as { iceServers: RTCIceServer[]; hasTurn: boolean };
      iceRef.current = ice.iceServers;
      setHasTurn(ice.hasTurn);
    } catch {
      iceRef.current = [{ urls: "stun:stun.l.google.com:19302" }];
    }

    if (Object.keys(channel_presence(channelRef.current)).length >= MAX_MESH_PARTICIPANTS) {
      setStatus("error");
      setError(`A sala está cheia (máximo de ${MAX_MESH_PARTICIPANTS} pessoas nesta versão).`);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      const startMuted = !canSpeak;
      stream.getAudioTracks().forEach((t) => (t.enabled = !startMuted));
      localRef.current = stream;
      setLocalStream(stream);
      setMuted(startMuted);
      stateRef.current.muted = startMuted;
    } catch (e) {
      setStatus("error");
      const name = (e as DOMException)?.name;
      setError(
        name === "NotAllowedError"
          ? "Permita o acesso ao microfone no navegador para entrar na sala."
          : name === "NotFoundError"
            ? "Nenhum microfone encontrado neste dispositivo."
            : "Não foi possível acessar o microfone.",
      );
      return;
    }

    joinedRef.current = true;
    setStatus("connected");
    await trackPresence();
  }, [canSpeak, trackPresence]);

  const leave = useCallback(async () => {
    joinedRef.current = false;
    for (const sid of [...peersRef.current.keys()]) closePeer(sid);
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocalStream(null);
    setVideoOn(false);
    setPeers({});
    setSpeaking({});
    setStatus("idle");
    await channelRef.current?.untrack();
  }, [closePeer]);

  const toggleMute = useCallback(async () => {
    if (!canSpeak) return;
    const next = !stateRef.current.muted;
    localRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
    stateRef.current.muted = next;
    await trackPresence();
  }, [canSpeak, trackPresence]);

  const toggleVideo = useCallback(async () => {
    if (!allowVideo || !localRef.current) return;
    const local = localRef.current;
    if (stateRef.current.videoOn) {
      local.getVideoTracks().forEach((t) => {
        t.stop();
        local.removeTrack(t);
      });
      for (const { pc } of peersRef.current.values()) {
        for (const s of pc.getSenders()) if (s.track?.kind === "video" || (s.track === null && isVideoSender(pc, s))) await s.replaceTrack(null);
      }
      setVideoOn(false);
      stateRef.current.videoOn = false;
    } else {
      let cam: MediaStream;
      try {
        cam = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } } });
      } catch {
        setError("Não foi possível acessar a câmera. Verifique a permissão do navegador.");
        return;
      }
      const track = cam.getVideoTracks()[0];
      if (!track) return;
      local.addTrack(track);
      for (const { pc } of peersRef.current.values()) {
        const sender = pc.getSenders().find((s) => isVideoSender(pc, s));
        if (sender) await sender.replaceTrack(track);
        else pc.addTrack(track, local); // dispara renegociação
      }
      setVideoOn(true);
      stateRef.current.videoOn = true;
    }
    setLocalStream(new MediaStream(local.getTracks()));
    await trackPresence();
  }, [allowVideo, trackPresence]);

  // Sai da sala ao fechar a aba
  useEffect(() => {
    const onUnload = () => {
      if (joinedRef.current) void channelRef.current?.untrack();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  return {
    sessionId,
    status,
    error,
    lobby,
    peers: Object.values(peers),
    muted,
    videoOn,
    localStream,
    speaking,
    hasTurn,
    join,
    leave,
    toggleMute,
    toggleVideo,
    clearError: () => setError(null),
  };
}

function channel_presence(ch: RealtimeChannel | null): Record<string, unknown> {
  return ch ? ch.presenceState() : {};
}

function isVideoSender(pc: RTCPeerConnection, s: RTCRtpSender) {
  if (s.track) return s.track.kind === "video";
  return pc.getTransceivers().some((t) => t.sender === s && t.receiver.track?.kind === "video");
}

function shallowEqual(a: Record<string, boolean>, b: Record<string, boolean>) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => a[k] === b[k]);
}
