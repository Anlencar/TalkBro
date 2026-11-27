"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { joinPublicServerAction } from "@/app/actions/discover";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";

export function JoinButton({ serverId, isMember }: { serverId: string; isMember: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();

  if (isMember) {
    return (
      <Link
        href={`/servers/${serverId}`}
        className="inline-flex h-9 items-center rounded-xl border border-line px-4 text-sm font-semibold hover:bg-surface-2"
      >
        Abrir
      </Link>
    );
  }
  return (
    <Button
      size="sm"
      loading={pending}
      onClick={() =>
        start(async () => {
          const res = await joinPublicServerAction(serverId);
          if (!res.ok) return toast.error("Não foi possível entrar", res.error);
          toast.success("Bem-vindo à comunidade!");
          router.push(`/servers/${serverId}`);
          router.refresh();
        })
      }
    >
      Entrar
    </Button>
  );
}
