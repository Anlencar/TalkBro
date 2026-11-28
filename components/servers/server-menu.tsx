"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BadgeCheck, ChevronDown, DoorOpen, FolderPlus, PlusCircle, Rocket, Settings, UserPlus } from "lucide-react";
import { CategoryModal, CreateChannelModal } from "./channel-creation";
import { leaveServerAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";
import { BoostPanel } from "./boost-panel";
import { InviteModal } from "./invite-modal";

interface Props {
  serverId: string;
  serverName: string;
  bannerUrl: string | null;
  canInvite: boolean;
  canSettings: boolean;
  canManageChannels: boolean;
  isOfficial?: boolean;
  categories?: string[];
  isOwner: boolean;
  boostLevel?: number;
}

export function ServerMenu({
  serverId,
  serverName,
  bannerUrl,
  canInvite,
  canSettings,
  canManageChannels,
  isOfficial = false,
  categories = [],
  isOwner,
  boostLevel = 0,
}: Props) {
  const [open, setOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [channelOpen, setChannelOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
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

  const hasItems = true;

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
          <span className="flex min-w-0 items-center gap-1.5">
            {boostLevel > 0 && (
              <span
                title={`Nível ${boostLevel} de impulso`}
                className={`flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  boostLevel === 3 ? "bg-amber-400 text-amber-950" : "bg-fuchsia-500/80 text-white"
                }`}
              >
                <Rocket className="h-3 w-3" /> {boostLevel}
              </span>
            )}
            <span className="truncate font-display text-lg font-extrabold drop-shadow">{serverName}</span>
            {isOfficial && (
              <BadgeCheck className="h-4 w-4 shrink-0 text-sky-400 drop-shadow" aria-label="Servidor oficial do TalkBro" />
            )}
          </span>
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
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setBoostOpen(true);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-fuchsia-400 hover:bg-fuchsia-500 hover:text-white"
          >
            Impulsionar servidor <Rocket className="h-4 w-4" />
          </button>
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
            <>
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setChannelOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-fg hover:bg-surface-2"
              >
                Criar canal <PlusCircle className="h-4 w-4" />
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setCategoryOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-fg hover:bg-surface-2"
              >
                Criar categoria <FolderPlus className="h-4 w-4" />
              </button>
            </>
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

      {canManageChannels && (
        <>
          <CreateChannelModal open={channelOpen} onClose={() => setChannelOpen(false)} serverId={serverId} categories={categories} />
          <CategoryModal open={categoryOpen} onClose={() => setCategoryOpen(false)} serverId={serverId} />
        </>
      )}

      <Modal open={boostOpen} onClose={() => setBoostOpen(false)} title="Impulsionar servidor" className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        {boostOpen && <BoostPanel serverId={serverId} serverName={serverName} />}
      </Modal>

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
