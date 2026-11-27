"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, DoorOpen, UserPlus } from "lucide-react";
import { leaveServerAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { InviteModal } from "./invite-modal";

interface Props {
  serverId: string;
  serverName: string;
  canInvite: boolean;
  isOwner: boolean;
}

export function ServerMenu({ serverId, serverName, canInvite, isOwner }: Props) {
  const [open, setOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const leave = () =>
    startTransition(async () => {
      const res = await leaveServerAction(serverId);
      if (!res.ok) {
        toast.error("Não foi possível sair", res.error);
        return;
      }
      setLeaveOpen(false);
      toast.info(`Você saiu de ${serverName}`);
      router.push("/home");
      router.refresh();
    });

  const hasItems = canInvite || !isOwner;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => hasItems && setOpen((o) => !o)}
        className="flex h-12 w-full items-center justify-between gap-2 border-b border-line px-4 text-left font-semibold transition hover:bg-surface-2"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="truncate">{serverName}</span>
        {hasItems && <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>

      {open && (
        <div role="menu" className="absolute left-2 right-2 top-14 z-30 rounded-xl border border-line bg-surface p-1.5 shadow-2xl animate-slide-up">
          {canInvite && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setInviteOpen(true);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-accent hover:bg-accent hover:text-white"
            >
              Convidar pessoas <UserPlus className="h-4 w-4" />
            </button>
          )}
          {!isOwner && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setLeaveOpen(true);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-danger hover:bg-danger hover:text-white"
            >
              Sair do servidor <DoorOpen className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {canInvite && (
        <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} serverId={serverId} serverName={serverName} />
      )}

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={`Sair de ${serverName}?`}
        description="Você só poderá voltar com um novo convite (ou pela descoberta, se o servidor for público)."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={leave} loading={pending}>
            Sair do servidor
          </Button>
        </div>
      </Modal>
    </div>
  );
}
