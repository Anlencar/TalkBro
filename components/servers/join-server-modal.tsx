"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { joinServerWithInviteAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";

export function JoinServerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const res = await joinServerWithInviteAction(code);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success("Você entrou no servidor!");
      setCode("");
      onClose();
      router.push(`/servers/${res.data.serverId}`);
      router.refresh();
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Entrar em um servidor"
      description="Cole o link ou o código de convite que você recebeu."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Link ou código de convite"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="https://talkbro.app/invite/aB3dE7xK"
          required
          autoFocus
          error={error}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} disabled={!code.trim()}>
            Entrar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
