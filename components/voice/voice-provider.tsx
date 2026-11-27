"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { VoiceEngine, type VoiceSnapshot } from "@/lib/voice/engine";

const VoiceContext = createContext<VoiceEngine | null>(null);
const EMPTY: VoiceSnapshot = { presence: {}, room: null, error: null };
const noopSubscribe = () => () => undefined;

/**
 * Mantém o motor de voz vivo em toda a área logada. Como o AppShell não
 * é desmontado ao navegar, a chamada continua ao trocar de canal/página.
 */
export function VoiceProvider({
  me,
  children,
}: {
  me: { id: string; name: string; avatarUrl: string | null };
  children: ReactNode;
}) {
  const [engine] = useState(() =>
    typeof window === "undefined" ? null : new VoiceEngine(getSupabaseBrowserClient(), me),
  );

  useEffect(() => {
    engine?.updateMe(me);
  }, [engine, me]);

  useEffect(() => () => engine?.destroy(), [engine]);

  return <VoiceContext.Provider value={engine}>{children}</VoiceContext.Provider>;
}

export function useVoiceEngine() {
  return useContext(VoiceContext);
}

export function useVoice(): VoiceSnapshot {
  const engine = useContext(VoiceContext);
  return useSyncExternalStore(
    engine ? engine.subscribe : noopSubscribe,
    engine ? engine.getSnapshot : () => EMPTY,
    () => EMPTY,
  );
}

/** Observa a presença das salas informadas enquanto o componente existir. */
export function useVoiceWatch(channelIds: string[]) {
  const engine = useContext(VoiceContext);
  const key = channelIds.join(",");
  useEffect(() => {
    if (!engine || !key) return;
    const releases = key.split(",").map((id) => engine.watch(id));
    return () => releases.forEach((r) => r());
  }, [engine, key]);
}
