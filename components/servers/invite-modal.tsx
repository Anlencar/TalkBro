"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Copy } from "lucide-react";
import { createInviteAction } from "@/app/actions/servers";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toaster";

const EXPIRY = [
  { value: 1, label: "1 hora" },
  { value: 24, label: "1 dia" },
  { value: 168, label: "7 dias" },
  { value: 720, label: "30 dias" },
  { value: 0, label: "Nunca" },
];
const USES = [
  { value: 0, label: "Sem limite" },
  { value: 1, label: "1 uso" },
  { value: 5, label: "5 usos" },
  { value: 10, label: "10 usos" },
  { value: 25, label: "25 usos" },
  { value: 100, label: "100 usos" },
];

const selectCls =
  "h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg focus:border-accent focus:outline-none";

export function InviteModal({
  open,
  onClose,
  serverId,
  serverName,
}: {
  open: boolean;
  onClose: () => void;
  serverId: string;
  serverName: string;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [expiresInHours, setExpires] = useState(168);
  const [maxUses, setMaxUses] = useState(0);
  const [link, setLink] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setLink(undefined);
      setCopied(false);
    }
  }, [open]);

  const generate = () =>
    startTransition(async () => {
      const res = await createInviteAction({ serverId, expiresInHours, maxUses });
      if (!res.ok) {
        toast.error("Não foi possível criar o convite", res.error);
        return;
      }
      setLink(`${window.location.origin}/invite/${res.data.code}`);
      setCopied(false);
    });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível copiar", "Selecione o link e copie manualmente.");
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Convidar amigos para ${serverName}`}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wide text-muted">Expira em</span>
            <select className={selectCls} value={expiresInHours} onChange={(e) => setExpires(Number(e.target.value))}>
              {EXPIRY.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wide text-muted">Limite de usos</span>
            <select className={selectCls} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))}>
              {USES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {link ? (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 p-1.5 pl-3 animate-fade-in">
            <input readOnly value={link} className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none" onFocus={(e) => e.target.select()} />
            <Button size="sm" onClick={copy} variant={copied ? "secondary" : "primary"}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
        ) : null}

        <Button className="w-full" onClick={generate} loading={pending} variant={link ? "secondary" : "primary"}>
          {link ? "Gerar outro link" : "Gerar link de convite"}
        </Button>
      </div>
    </Modal>
  );
}
