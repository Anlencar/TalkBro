"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

/**
 * Motor de voz/vídeo do TalkBro (fora do React).
 *
 * Fica vivo durante toda a sessão no app: trocar de página NÃO derruba a
 * chamada. Também observa quem está em cada sala de voz (presença), para a
 * barra lateral mostrar os participantes mesmo de quem não entrou.
 *
 * - Sinalização WebRTC e presença: tópico privado voice:{channelId} no
 *   Supabase Realtime (autorizado no banco por connect_voice). Chamadas em
 *   conversa privada usam o id "dm:{conversationId}" → tópico dmcall:{id}.
 * - Topologia: malha P2P com "perfect negotiation".
 */

export type RoomStatus = "idle" | "joining" | "connected";
export type PeerState = "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed";

export interface Participant {
  sessionId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  muted: boolean;
  video: boolean;
  /** Está transmitindo a tela (em vez da câmera) */
  screen: boolean;
}

export interface RemotePeer extends Participant {
  /** Stream estável (mesmo objeto); use trackKey para saber quando mudou */
  stream: MediaStream | null;
  trackKey: string;
  state: PeerState;
}

export interface RoomSnapshot {
  channelId: string;
  channelName: string;
  serverId: string;
  sessionId: string;
  status: RoomStatus;
  muted: boolean;
  deafened: boolean;
  videoOn: boolean;
  screenOn: boolean;
  canSpeak: boolean;
  allowVideo: boolean;
  localStream: MediaStream | null;
  peers: RemotePeer[];
  speaking: Record<string, boolean>;
  volumes: Record<string, number>;
  hasTurn: boolean;
  audioKbps: number;
  href: string;
}

export interface VoiceSnapshot {
  presence: Record<string, Participant[]>;
  room: RoomSnapshot | null;
  error: string | null;
}

type PresenceMeta = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  muted: boolean;
  video: boolean;
  screen?: boolean;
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
  state: PeerState;
  audio: HTMLAudioElement;
}

interface Topic {
  channel: RealtimeChannel;
  refs: number;
  subscribed: boolean;
}

export const MAX_MESH_PARTICIPANTS = 8;

/** Nome do tópico do Realtime para uma sala (canal de voz ou chamada na DM). */
export function voiceTopic(roomId: string) {
  return roomId.startsWith("dm:") ? `dmcall:${roomId.slice(3)}` : `voice:${roomId}`;
}

export class VoiceEngine {
  private topics = new Map<string, Topic>();
  private presence: Record<string, Participant[]> = {};
  private peers = new Map<string, PeerEntry>();
  private room: Omit<RoomSnapshot, "peers" | "localStream"> | null = null;
  private local: MediaStream | null = null;
  private ice: RTCIceServer[] = [];
  private error: string | null = null;
  private listeners = new Set<() => void>();
  private snapshot: VoiceSnapshot = { presence: {}, room: null, error: null };
  private audioCtx: AudioContext | null = null;
  private analysers = new Map<string, { an: AnalyserNode; src: MediaStreamAudioSourceNode }>();
  private speakTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private supabase: SupabaseClient,
    private me: { id: string; name: string; avatarUrl: string | null },
  ) {}

  // ---------------------------------------------------------------
  // Store (useSyncExternalStore)
  // ---------------------------------------------------------------
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;

  private emit() {
    const room: RoomSnapshot | null = this.room
      ? {
          ...this.room,
          localStream: this.local,
          peers: this.remotePeers(),
        }
      : null;
    this.snapshot = { presence: { ...this.presence }, room, error: this.error };
    this.listeners.forEach((l) => l());
  }

  private remotePeers(): RemotePeer[] {
    if (!this.room) return [];
    const list = this.presence[this.room.channelId] ?? [];
    return list
      .filter((p) => p.sessionId !== this.room!.sessionId)
      .map((p) => {
        const e = this.peers.get(p.sessionId);
        return {
          ...p,
          stream: e ? e.stream : null,
          trackKey: e ? e.stream.getTracks().map((t) => t.id).join(",") : "",
          state: e?.state ?? "new",
        };
      });
  }

  updateMe(me: { id: string; name: string; avatarUrl: string | null }) {
    this.me = me;
  }

  clearError() {
    this.error = null;
    this.emit();
  }

  // ---------------------------------------------------------------
  // Observação de salas (presença), com contagem de referências
  // ---------------------------------------------------------------
  watch(channelId: string): () => void {
    let topic = this.topics.get(channelId);
    if (!topic) {
      const channel = this.supabase.channel(voiceTopic(channelId), {
        config: { private: true, broadcast: { self: false }, presence: { key: crypto.randomUUID() } },
      });
      topic = { channel, refs: 0, subscribed: false };
      this.topics.set(channelId, topic);

      channel.on("presence", { event: "sync" }, () => this.onPresence(channelId));
      channel.on("broadcast", { event: "signal" }, (msg) => {
        if (this.room?.channelId === channelId) void this.onSignal(msg.payload as Signal);
      });

      const t = topic;
      void (async () => {
        await this.supabase.realtime.setAuth();
        channel.subscribe((s) => {
          if (s === "SUBSCRIBED") {
            t.subscribed = true;
            // Reconexão: volta a anunciar a presença se estiver na sala
            if (this.room?.channelId === channelId && this.room.status === "connected") void this.track();
          }
        });
      })();
    }
    topic.refs++;
    return () => this.unwatch(channelId);
  }

  private unwatch(channelId: string) {
    const topic = this.topics.get(channelId);
    if (!topic) return;
    topic.refs--;
    // Nunca fecha o tópico da sala em que o usuário está
    if (topic.refs <= 0 && this.room?.channelId !== channelId) {
      this.topics.delete(channelId);
      delete this.presence[channelId];
      void this.supabase.removeChannel(topic.channel);
      this.emit();
    }
  }

  private onPresence(channelId: string) {
    const topic = this.topics.get(channelId);
    if (!topic) return;
    const state = topic.channel.presenceState<PresenceMeta>();
    const list: Participant[] = [];
    for (const metas of Object.values(state)) {
      for (const m of metas) {
        const sid = (m as unknown as { sessionId?: string }).sessionId;
        if (!sid) continue;
        list.push({
          sessionId: sid,
          userId: m.userId,
          name: m.name,
          avatarUrl: m.avatarUrl,
          muted: m.muted,
          video: m.video,
          screen: !!m.screen,
        });
      }
    }
    this.presence[channelId] = list;

    if (this.room?.channelId === channelId && this.room.status === "connected") {
      const sids = new Set(list.map((p) => p.sessionId));
      for (const p of list) {
        // O lado "não educado" inicia a conexão; o outro responde à oferta
        if (p.sessionId !== this.room.sessionId && this.room.sessionId < p.sessionId) this.createPeer(p.sessionId);
      }
      for (const sid of [...this.peers.keys()]) if (!sids.has(sid)) this.closePeer(sid);
      this.refreshAnalysers();
    }
    this.emit();
  }

  // ---------------------------------------------------------------
  // Entrar / sair
  // ---------------------------------------------------------------
  async join(opts: {
    channelId: string;
    channelName: string;
    /** Servidor do canal; vazio em chamadas de DM */
    serverId: string;
    canSpeak: boolean;
    allowVideo: boolean;
    /** Qualidade do áudio em kbps (sobe com os impulsos do servidor) */
    audioKbps?: number;
    /** Página para onde o painel "Voz conectada" leva */
    href?: string;
  }) {
    if (this.room?.channelId === opts.channelId) return;
    if (this.room) await this.leave();

    const release = this.watch(opts.channelId);
    const sessionId = crypto.randomUUID();
    this.error = null;
    this.room = {
      channelId: opts.channelId,
      channelName: opts.channelName,
      serverId: opts.serverId,
      sessionId,
      status: "joining",
      muted: !opts.canSpeak,
      deafened: false,
      videoOn: false,
      screenOn: false,
      canSpeak: opts.canSpeak,
      allowVideo: opts.allowVideo,
      speaking: {},
      volumes: {},
      hasTurn: true,
      audioKbps: opts.audioKbps ?? 64,
      href: opts.href ?? (opts.serverId ? `/servers/${opts.serverId}/channels/${opts.channelId}` : "/home"),
    };
    this.releaseRoomWatch = release;
    this.emit();

    try {
      const res = await fetch("/api/ice", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { iceServers: RTCIceServer[]; hasTurn: boolean };
      this.ice = data.iceServers;
      if (this.room) this.room.hasTurn = data.hasTurn;
    } catch {
      this.ice = [{ urls: "stun:stun.l.google.com:19302" }];
    }

    if ((this.presence[opts.channelId]?.length ?? 0) >= MAX_MESH_PARTICIPANTS) {
      return this.fail(`A sala está cheia (máximo de ${MAX_MESH_PARTICIPANTS} pessoas nesta versão).`);
    }

    try {
      this.local = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      return this.fail(
        name === "NotAllowedError"
          ? "Permita o acesso ao microfone no navegador para entrar na sala."
          : name === "NotFoundError"
            ? "Nenhum microfone encontrado neste dispositivo."
            : "Não foi possível acessar o microfone.",
      );
    }
    if (!this.room || this.room.sessionId !== sessionId) {
      this.local.getTracks().forEach((t) => t.stop());
      this.local = null;
      return;
    }
    this.local.getAudioTracks().forEach((t) => (t.enabled = !this.room!.muted));
    this.room.status = "connected";
    this.startSpeakingDetection();
    await this.track();
    this.onPresence(opts.channelId);
  }

  private releaseRoomWatch: (() => void) | null = null;

  private fail(message: string) {
    this.error = message;
    this.teardownRoom();
    this.emit();
  }


  async leave() {
    const topic = this.room ? this.topics.get(this.room.channelId) : undefined;
    // Sai da presença antes de soltar o tópico
    if (topic) await topic.channel.untrack().catch(() => undefined);
    this.teardownRoom();
    this.emit();
  }

  private teardownRoom() {
    for (const sid of [...this.peers.keys()]) this.closePeer(sid);
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = null;
    this.stopSpeakingDetection();
    const release = this.releaseRoomWatch;
    this.releaseRoomWatch = null;
    this.room = null;
    release?.();
  }

  private async track() {
    if (!this.room) return;
    const topic = this.topics.get(this.room.channelId);
    if (!topic) return;
    await topic.channel.track({
      sessionId: this.room.sessionId,
      userId: this.me.id,
      name: this.me.name,
      avatarUrl: this.me.avatarUrl,
      muted: this.room.muted || this.room.deafened,
      video: this.room.videoOn || this.room.screenOn,
      screen: this.room.screenOn,
    });
  }

  // ---------------------------------------------------------------
  // Controles
  // ---------------------------------------------------------------
  async toggleMute() {
    if (!this.room || !this.room.canSpeak) return;
    this.room.muted = !this.room.muted;
    if (!this.room.muted) this.room.deafened = false;
    this.applyAudioState();
    await this.track();
    this.emit();
  }

  /** Ensurdecer: não ouve ninguém (e fica mudo). */
  async toggleDeafen() {
    if (!this.room) return;
    this.room.deafened = !this.room.deafened;
    this.applyAudioState();
    await this.track();
    this.emit();
  }

  private applyAudioState() {
    if (!this.room) return;
    const micOn = !this.room.muted && !this.room.deafened;
    this.local?.getAudioTracks().forEach((t) => (t.enabled = micOn));
    for (const [sid, e] of this.peers) {
      e.audio.muted = this.room.deafened;
      e.audio.volume = (this.room.volumes[sid] ?? 100) / 100;
    }
  }

  setVolume(sessionId: string, volume: number) {
    if (!this.room) return;
    this.room.volumes = { ...this.room.volumes, [sessionId]: Math.max(0, Math.min(100, volume)) };
    this.applyAudioState();
    this.emit();
  }

  toggleVideo() {
    return this.setVideoSource(this.room?.videoOn ? null : "camera");
  }

  toggleScreen() {
    return this.setVideoSource(this.room?.screenOn ? null : "screen");
  }

  /** Troca o vídeo enviado: câmera, tela ou nada. Só existe uma trilha de vídeo por vez. */
  private async setVideoSource(source: "camera" | "screen" | null) {
    if (!this.room || !this.room.allowVideo || !this.local) return;
    let track: MediaStreamTrack | null = null;
    if (source) {
      try {
        const media =
          source === "camera"
            ? await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
              })
            : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false });
        track = media.getVideoTracks()[0] ?? null;
      } catch (e) {
        // Cancelar a escolha da tela não é erro
        if ((e as DOMException)?.name !== "NotAllowedError" || source === "camera") {
          this.error =
            source === "camera"
              ? "Não foi possível acessar a câmera. Verifique a permissão do navegador."
              : "Não foi possível compartilhar a tela neste navegador.";
          this.emit();
        }
        return;
      }
      if (!track || !this.room) {
        track?.stop();
        return;
      }
      if (source === "screen") {
        track.contentHint = "detail";
        // Parou pelo botão do navegador ("Parar de compartilhar")
        track.onended = () => {
          if (this.room?.screenOn) void this.setVideoSource(null);
        };
      }
    }

    const local = this.local;
    local.getVideoTracks().forEach((t) => {
      t.onended = null;
      t.stop();
      local.removeTrack(t);
    });
    if (track) local.addTrack(track);
    for (const { pc } of this.peers.values()) {
      const sender = pc.getSenders().find((s) => isVideoSender(pc, s));
      if (sender) await sender.replaceTrack(track);
      else if (track) pc.addTrack(track, local);
    }
    this.room.videoOn = source === "camera";
    this.room.screenOn = source === "screen";
    this.local = new MediaStream(local.getTracks());
    await this.track();
    this.emit();
  }

  // ---------------------------------------------------------------
  // WebRTC
  // ---------------------------------------------------------------
  private send(s: Omit<Signal, "from">) {
    if (!this.room) return;
    const topic = this.topics.get(this.room.channelId);
    void topic?.channel.send({ type: "broadcast", event: "signal", payload: { ...s, from: this.room.sessionId } });
  }

  private createPeer(sid: string): PeerEntry {
    const existing = this.peers.get(sid);
    if (existing) return existing;
    const room = this.room!;

    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.setAttribute("playsinline", "");
    audio.dataset.talkbroVoice = sid;
    audio.style.display = "none";
    document.body.appendChild(audio);

    const entry: PeerEntry = {
      pc,
      polite: room.sessionId > sid,
      makingOffer: false,
      ignoreOffer: false,
      stream: new MediaStream(),
      state: "connecting",
      audio,
    };
    this.peers.set(sid, entry);

    const local = this.local;
    local?.getTracks().forEach((t) => {
      const sender = pc.addTrack(t, local);
      if (t.kind === "audio") void limitBitrate(sender, room.audioKbps);
    });

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) this.send({ to: sid, description: pc.localDescription.toJSON() });
      } catch {
        /* nova negociação será disparada */
      } finally {
        entry.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send({ to: sid, candidate: candidate.toJSON() });
    };
    pc.ontrack = ({ track }) => {
      entry.stream.addTrack(track);
      track.onended = () => entry.stream.removeTrack(track);
      if (track.kind === "audio") {
        audio.srcObject = new MediaStream(entry.stream.getAudioTracks());
        void audio.play().catch(() => undefined);
        this.applyAudioState();
        this.refreshAnalysers();
      }
      this.emit();
    };
    pc.onconnectionstatechange = () => {
      entry.state = pc.connectionState as PeerState;
      if (pc.connectionState === "failed") pc.restartIce();
      this.emit();
    };
    return entry;
  }

  private closePeer(sid: string) {
    const e = this.peers.get(sid);
    if (!e) return;
    e.pc.onicecandidate = null;
    e.pc.ontrack = null;
    e.pc.onnegotiationneeded = null;
    e.pc.onconnectionstatechange = null;
    e.pc.close();
    e.audio.srcObject = null;
    e.audio.remove();
    this.peers.delete(sid);
    const a = this.analysers.get(sid);
    if (a) {
      a.src.disconnect();
      this.analysers.delete(sid);
    }
  }

  private async onSignal(s: Signal) {
    if (!this.room || this.room.status !== "connected" || s.to !== this.room.sessionId) return;
    const entry = this.peers.get(s.from) ?? this.createPeer(s.from);
    const pc = entry.pc;
    try {
      if (s.description) {
        const collision = s.description.type === "offer" && (entry.makingOffer || pc.signalingState !== "stable");
        entry.ignoreOffer = !entry.polite && collision;
        if (entry.ignoreOffer) return;
        await pc.setRemoteDescription(s.description);
        if (s.description.type === "offer") {
          await pc.setLocalDescription();
          if (pc.localDescription) this.send({ to: s.from, description: pc.localDescription.toJSON() });
        }
      } else if (s.candidate) {
        try {
          await pc.addIceCandidate(s.candidate);
        } catch (e) {
          if (!entry.ignoreOffer) throw e;
        }
      }
    } catch {
      entry.state = "failed";
      this.emit();
    }
  }

  // ---------------------------------------------------------------
  // Quem está falando
  // ---------------------------------------------------------------
  private startSpeakingDetection() {
    const Ctx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.audioCtx = new Ctx();
    void this.audioCtx.resume().catch(() => undefined);
    this.refreshAnalysers();
    const buf = new Uint8Array(512);
    // Guarda o último instante com voz de cada um: o anel só apaga depois
    // de ~500 ms de silêncio, então não fica piscando entre as sílabas.
    const lastLoud = new Map<string, number>();
    this.speakTimer = setInterval(() => {
      if (!this.room) return;
      const now = performance.now();
      const next: Record<string, boolean> = {};
      for (const [key, { an }] of this.analysers) {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        if (Math.sqrt(sum / buf.length) > 5) lastLoud.set(key, now);
        next[key] = now - (lastLoud.get(key) ?? -Infinity) < 500;
      }
      if (this.room.muted || this.room.deafened) next.me = false;
      if (!shallowEqual(this.room.speaking, next)) {
        this.room.speaking = next;
        this.emit();
      }
    }, 100);
  }

  private refreshAnalysers() {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const attach = (key: string, stream: MediaStream | null) => {
      if (!stream || !stream.getAudioTracks().length || this.analysers.has(key)) return;
      const src = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an); // só mede; o som toca pelo <audio>
      this.analysers.set(key, { an, src });
    };
    attach("me", this.local);
    for (const [sid, e] of this.peers) attach(sid, e.stream);
  }

  private stopSpeakingDetection() {
    if (this.speakTimer) clearInterval(this.speakTimer);
    this.speakTimer = null;
    for (const { src } of this.analysers.values()) src.disconnect();
    this.analysers.clear();
    void this.audioCtx?.close().catch(() => undefined);
    this.audioCtx = null;
  }

  destroy() {
    void this.leave();
    for (const [id, t] of this.topics) {
      void this.supabase.removeChannel(t.channel);
      this.topics.delete(id);
    }
    this.listeners.clear();
  }
}

async function limitBitrate(sender: RTCRtpSender, kbps: number) {
  try {
    const params = sender.getParameters();
    params.encodings = params.encodings?.length ? params.encodings : [{}];
    params.encodings[0]!.maxBitrate = kbps * 1000;
    await sender.setParameters(params);
  } catch {
    /* nem todo navegador permite antes da negociação */
  }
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
