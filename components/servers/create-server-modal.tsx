"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createServerAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { useShell } from "@/components/layout/app-shell";

export function CreateServerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { profile } = useShell();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  const close = () => {
    setError(undefined);
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const res = await createServerAction({ name, isPublic });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success("Servidor criado!", "Convide seus amigos para começar a conversa.");
      setName("");
      setIsPublic(false);
      onClose();
      router.push(`/servers/${res.data.id}`);
      router.refresh();
    });
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Crie seu servidor"
      description="Seu servidor é onde você e sua galera se encontram. Dê um nome e personalize depois."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Nome do servidor"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`Servidor de ${profile.display_name || profile.username}`}
          maxLength={100}
          required
          autoFocus
          error={error}
        />
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface-2 p-3.5">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--tb-accent)]"
          />
          <span>
            <span className="block text-sm font-semibold text-fg">Comunidade pública</span>
            <span className="block text-xs text-muted">
              Aparece na página de descoberta e qualquer pessoa pode entrar sem convite.
            </span>
          </span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} disabled={name.trim().length < 2}>
            Criar servidor
          </Button>
        </div>
      </form>
    </Modal>
  );
}
