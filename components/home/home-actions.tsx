"use client";

import { useState } from "react";
import { LogIn, Plus } from "lucide-react";
import { CreateServerModal } from "@/components/servers/create-server-modal";
import { JoinServerModal } from "@/components/servers/join-server-modal";
import { Button } from "@/components/ui/button";

export function HomeActions() {
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  return (
    <>
      <Button size="lg" onClick={() => setCreateOpen(true)}>
        <Plus className="h-5 w-5" /> Criar servidor
      </Button>
      <Button size="lg" variant="secondary" onClick={() => setJoinOpen(true)}>
        <LogIn className="h-5 w-5" /> Entrar com convite
      </Button>
      <CreateServerModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <JoinServerModal open={joinOpen} onClose={() => setJoinOpen(false)} />
    </>
  );
}
