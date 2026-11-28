"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Check, MessageCircle, Phone, Search, UserMinus, UserPlus, X } from "lucide-react";
import { openDmAction } from "@/app/actions/dm";
import { useShell } from "@/components/layout/app-shell";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toaster";
import { useVoiceEngine } from "@/components/voice/voice-provider";
import { friendlyError } from "@/lib/errors";
import { nameClass, visibleItem } from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { FriendProfile, FriendRequest } from "@/services/social-queries";
import type { PresenceStatus } from "@/types/models";

type Tab = "online" | "all" | "pending" | "add";

const presenceOf = (p: FriendProfile): PresenceStatus | "offline" =>
  p.presence === "invisible" || !p.presence ? "offline" : (p.presence as PresenceStatus);

export function FriendsView({ friends, requests }: { friends: FriendProfile[]; requests: FriendRequest[] }) {
  const incoming = requests.filter((r) => r.incoming).length;
  const [tab, setTab] = useState<Tab>(incoming ? "pending" : friends.length ? "online" : "add");
  const [filter, setFilter] = useState("");

  const online = friends.filter((f) => presenceOf(f) !== "offline");
  const list = (tab === "online" ? online : friends).filter((f) =>
    `${f.display_name ?? ""} ${f.username}`.toLowerCase().includes(filter.toLowerCase()),
  );

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "online", label: "Online" },
    { id: "all", label: "Todos" },
    { id: "pending", label: "Pendentes", badge: incoming },
    { id: "add", label: "Adicionar amigo" },
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition",
              tab === t.id
                ? t.id === "add"
                  ? "bg-success text-white"
                  : "bg-accent text-white"
                : t.id === "add"
                  ? "text-success hover:bg-success/10"
                  : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            {t.label}
            {!!t.badge && <span className="rounded-full bg-danger px-1.5 text-[11px] text-white">{t.badge}</span>}
          </button>
        ))}
      </div>

      {tab === "add" ? (
        <AddFriend />
      ) : tab === "pending" ? (
        <PendingList requests={requests} />
      ) : (
        <>
          <label className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3">
            <Search className="h-4 w-4 text-faint" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Buscar amigos"
              className="h-10 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <p className="px-1 text-[11px] font-bold uppercase tracking-wide text-faint">
            {tab === "online" ? "Online" : "Todos os amigos"} — {list.length}
          </p>
          {list.length === 0 ? (
            <EmptyState
              title={friends.length ? "Ninguém por aqui" : "Você ainda não tem amigos no TalkBro"}
              description={friends.length ? "Nenhum amigo encontrado nesta lista." : "Adicione alguém pelo nome de usuário."}
            />
          ) : (
            <ul className="divide-y divide-line rounded-3xl border border-line bg-surface">
              {list.map((f) => (
                <FriendRow key={f.id} friend={f} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function FriendRow({ friend: f }: { friend: FriendProfile }) {
  const router = useRouter();
  const toast = useToast();
  const engine = useVoiceEngine();
  const { profile } = useShell();
  const [pending, start] = useTransition();
  const name = f.display_name || f.username;
  const deco = visibleItem(f.avatar_decoration, f.premium_until);
  const style = visibleItem(f.name_style, f.premium_until);

  const openDm = async () => {
    const res = await openDmAction(f.id);
    if (!res.ok) {
      toast.error("Não foi possível abrir a conversa", res.error);
      return null;
    }
    return res.data.conversationId;
  };

  const message = () =>
    start(async () => {
      const id = await openDm();
      if (id) router.push(`/dm/${id}`);
    });

  const call = () =>
    start(async () => {
      const id = await openDm();
      if (!id || !engine) return;
      const { error } = await getSupabaseBrowserClient().rpc("ring_dm_call", { p_conversation: id });
      if (error) {
        toast.error("Não foi possível ligar", friendlyError(error));
        return;
      }
      router.push(`/dm/${id}`);
      await engine.join({
        channelId: `dm:${id}`,
        channelName: name,
        serverId: "",
        canSpeak: true,
        allowVideo: true,
        audioKbps: 96,
        href: `/dm/${id}`,
      });
    });

  const remove = async () => {
    if (!window.confirm(`Desfazer a amizade com ${name}?`)) return;
    const [a, b] = [profile.id, f.id].sort();
    const { error } = await getSupabaseBrowserClient().from("friendships").delete().eq("user_a", a!).eq("user_b", b!);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else {
      toast.success("Amizade desfeita");
      router.refresh();
    }
  };

  const iconBtn = "rounded-full bg-surface-2 p-2.5 text-muted transition hover:bg-surface-3 hover:text-fg disabled:opacity-40";
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar src={f.avatar_url} alt="" size={40} presence={presenceOf(f)} decoration={deco} decorationMeta={f.decoration_meta} />
      <div className="min-w-0 flex-1">
        <p className={cn("truncate font-semibold", nameClass(style))}>{name}</p>
        <p className="truncate text-xs text-muted">{f.custom_status || `@${f.username}`}</p>
      </div>
      <div className="flex gap-1.5">
        <button className={iconBtn} onClick={message} disabled={pending} title="Mensagem" aria-label={`Mensagem para ${name}`}>
          <MessageCircle className="h-4 w-4" />
        </button>
        <button className={iconBtn} onClick={call} disabled={pending} title="Ligar" aria-label={`Ligar para ${name}`}>
          <Phone className="h-4 w-4" />
        </button>
        <button
          className={cn(iconBtn, "hover:text-danger")}
          onClick={() => void remove()}
          title="Desfazer amizade"
          aria-label={`Desfazer amizade com ${name}`}
        >
          <UserMinus className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}

function PendingList({ requests }: { requests: FriendRequest[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const sorted = useMemo(() => [...requests].sort((a, b) => Number(b.incoming) - Number(a.incoming)), [requests]);

  const respond = async (id: string, accept: boolean) => {
    setBusy(id);
    const { error } = await getSupabaseBrowserClient().rpc("respond_friend_request", { p_request: id, p_accept: accept });
    setBusy(null);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else {
      if (accept) toast.success("Agora vocês são amigos!");
      router.refresh();
    }
  };

  if (!requests.length)
    return <EmptyState title="Nenhum pedido pendente" description="Pedidos de amizade enviados e recebidos aparecem aqui." />;

  return (
    <ul className="divide-y divide-line rounded-3xl border border-line bg-surface">
      {sorted.map((r) => {
        const name = r.other.display_name || r.other.username;
        return (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <Avatar src={r.other.avatar_url} alt="" size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{name}</p>
              <p className="text-xs text-muted">{r.incoming ? "Quer ser seu amigo" : "Pedido enviado"}</p>
            </div>
            {r.incoming ? (
              <div className="flex gap-1.5">
                <Button size="sm" onClick={() => void respond(r.id, true)} loading={busy === r.id} aria-label={`Aceitar ${name}`}>
                  <Check className="h-4 w-4" /> Aceitar
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void respond(r.id, false)} disabled={busy === r.id} aria-label={`Recusar ${name}`}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => void respond(r.id, false)} loading={busy === r.id}>
                Cancelar
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function AddFriend() {
  const { profile } = useShell();
  const router = useRouter();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = username.trim().replace(/^@/, "");
    if (!u) return;
    setLoading(true);
    setMsg(null);
    const supabase = getSupabaseBrowserClient();
    const { data: target } = await supabase.from("profiles").select("id, username").eq("username", u).maybeSingle();
    if (!target) {
      setLoading(false);
      setMsg({ ok: false, text: `Não encontramos ninguém com o usuário @${u}.` });
      return;
    }
    if (target.id === profile.id) {
      setLoading(false);
      setMsg({ ok: false, text: "Esse é você! 😄" });
      return;
    }
    const { error } = await supabase.from("friendship_requests").insert({ sender_id: profile.id, receiver_id: target.id });
    setLoading(false);
    if (error) {
      setMsg({ ok: false, text: friendlyError(error) });
      return;
    }
    setMsg({ ok: true, text: `Pedido enviado para @${target.username}!` });
    setUsername("");
    toast.success("Pedido de amizade enviado!");
    router.refresh();
  };

  return (
    <form onSubmit={send} className="rounded-3xl border border-line bg-surface p-5">
      <h2 className="font-display text-lg font-extrabold">Adicionar amigo</h2>
      <p className="mt-1 text-sm text-muted">Digite o nome de usuário. Depois que aceitarem, vocês podem conversar e se ligar.</p>
      <div className="mt-4 flex gap-2">
        <label className="flex flex-1 items-center rounded-2xl border border-line bg-surface-2 px-3 focus-within:border-accent">
          <span className="text-faint">@</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="usuario"
            maxLength={33}
            className="h-11 flex-1 bg-transparent px-1 text-sm outline-none"
            aria-label="Nome de usuário"
            autoComplete="off"
          />
        </label>
        <Button type="submit" loading={loading} disabled={!username.trim()}>
          <UserPlus className="h-4 w-4" /> Enviar pedido
        </Button>
      </div>
      {msg && <p className={cn("mt-2 text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p>}
    </form>
  );
}
