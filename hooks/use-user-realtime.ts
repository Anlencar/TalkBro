"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Assina o tópico privado user:{id} (uma vez para o app todo):
 * - "membership": entrou/saiu/foi removido de servidores → atualiza a barra lateral
 * - "dm_activity": nova mensagem privada → atualiza a lista de DMs e não lidas
 * - "friends": pedidos de amizade / amizades mudaram → atualiza a tela
 * - "call": alguém está ligando → evento "talkbro:call" (IncomingCallNotice)
 */
export function useUserRealtime(userId: string) {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Agrupa várias atualizações seguidas em uma única
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };

    const channel = supabase.channel(`user:${userId}`, { config: { private: true } });
    channel.on("broadcast", { event: "membership" }, refresh);
    channel.on("broadcast", { event: "dm_activity" }, (msg) => {
      const p = msg.payload as { conversation_id?: string; author_id?: string };
      // A própria mensagem enviada não precisa atualizar a lista
      if (p.author_id === userId && pathRef.current === `/dm/${p.conversation_id}`) return;
      refresh();
    });

    channel.on("broadcast", { event: "friends" }, refresh);
    channel.on("broadcast", { event: "call" }, (msg) => {
      window.dispatchEvent(new CustomEvent("talkbro:call", { detail: msg.payload }));
    });

    (async () => {
      await supabase.realtime.setAuth();
      if (!cancelled) channel.subscribe();
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);
}
