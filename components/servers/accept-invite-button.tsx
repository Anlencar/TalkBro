"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { joinServerWithInviteAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";

export function AcceptInviteButton({ code }: { code: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const accept = () =>
    startTransition(async () => {
      const res = await joinServerWithInviteAction(code);
      if (!res.ok) {
        toast.error("Não foi possível entrar", res.error);
        return;
      }
      router.push(`/servers/${res.data.serverId}`);
      router.refresh();
    });

  return (
    <Button size="lg" className="w-full" onClick={accept} loading={pending}>
      Aceitar convite
    </Button>
  );
}
