"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Assina o tópico privado user:{id}. Por enquanto reage a mudanças de
 * participação em servidores (entrada, expulsão, banimento) atualizando
 * os dados do servidor. Notificações e DMs entram nas próximas etapas.
 */
export function useUserRealtime(userId: string) {
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let cancelled = false;
    const channel = supabase.channel(`user:${userId}`, { config: { private: true } });

    channel.on("broadcast", { event: "membership" }, () => router.refresh());

    (async () => {
      await supabase.realtime.setAuth(); // usa o token da sessão atual
      if (!cancelled) channel.subscribe();
    })();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [userId, router]);
}
