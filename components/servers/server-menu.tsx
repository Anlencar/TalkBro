"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, DoorOpen, PlusCircle, Settings, UserPlus } from "lucide-react";
import { leaveServerAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { InviteModal } from "./invite-modal";

interface Props {
  serverId: string;
  serverName: string;
  bannerUrl: string | null;
  canInvite: boolean;
  canSettings: boolean;
  canManageChannels: boolean;
  isOwner: boolean;
}

export function ServerMenu({ serverId, serverName, bannerUrl, canInvite, canSettings, canManageChannels, isOwner }: Props) {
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

  const hasItems = canInvite || canSettings || canManageChannels || !isOwner;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => hasItems && setOpen((o) => !o)}
        className="relative block w-full overflow-hidden text-left"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {bannerUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- banner pode ser GIF animado
          <img src={bannerUrl} alt="" className="h-24 w-full object-cover" />
        ) : (
          <div className="h-14 w-full bg-gradient-to-br from-accent/50 via-accent-strong/20 to-transparent" />
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-surface via-surface/40 to-transparent" />
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-4 pb-2.5">
          <span className="truncate font-display text-lg font-extrabold drop-shadow">{serverName}</span>
          {hasItems && (
            <ChevronDown className={`h-5 w-5 shrink-0 rounded-full bg-surface/70 p-0.5 transition-transform ${open ? "rotate-180" : ""}`} />
          )}
        </span>
      </button>

      {open && (
        <div role="menu" className="absolute left-2 right-2 top-full z-30 mt-1 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl animate-slide-up">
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
          {canSettings && (
            <Link
              role="menuitem"
              href={`/servers/${serverId}/settings`}
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-fg hover:bg-surface-2"
            >
              Configurações do servidor <Settings className="h-4 w-4" />
            </Link>
          )}
          {canManageChannels && (
            <Link
              role="menuitem"
              href={`/servers/${serverId}/settings?tab=channels`}
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-fg hover:bg-surface-2"
            >
              Criar canal <PlusCircle className="h-4 w-4" />
            </Link>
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
