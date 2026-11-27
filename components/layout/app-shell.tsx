"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useUserRealtime } from "@/hooks/use-user-realtime";
import type { Profile, Server } from "@/types/models";
import { ServerRail } from "./server-rail";

interface ShellData {
  profile: Profile;
  servers: Server[];
}

const ShellContext = createContext<ShellData | null>(null);

export function useShell(): ShellData {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell precisa estar dentro de <AppShell>.");
  return ctx;
}

export function AppShell({ profile, servers, children }: ShellData & { children: ReactNode }) {
  // Uma única assinatura do tópico user:{id} para toda a aplicação
  useUserRealtime(profile.id);

  return (
    <ShellContext.Provider value={{ profile, servers }}>
      <div className="flex h-dvh overflow-hidden bg-bg">
        <ServerRail className="hidden md:flex" />
        <div className="flex min-w-0 flex-1">{children}</div>
      </div>
    </ShellContext.Provider>
  );
}
