"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Brush, Clock, Crown, ImagePlus, Trash2, XCircle, CheckCircle2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ImageCropper } from "@/components/ui/image-cropper";
import { useToast } from "@/components/ui/toaster";
import { friendlyError } from "@/lib/errors";
import {
  COIN_NAME,
  CREATOR_SHARE,
  formatCoins,
  frameSrc,
  FRAME_PRICE_MAX,
  FRAME_PRICE_MIN,
  TB_COIN_ICON,
} from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { MyFrame } from "@/services/shop-queries";
import type { Profile } from "@/types/models";

const TYPES = ["image/png", "image/gif", "image/webp"];
const MAX_BYTES = 1024 * 1024;

const STATUS = {
  pending: { label: "Em análise", icon: Clock, cls: "bg-warning/15 text-warning" },
  approved: { label: "Na loja", icon: CheckCircle2, cls: "bg-success/15 text-success" },
  rejected: { label: "Recusada", icon: XCircle, cls: "bg-danger/15 text-danger" },
} as const;

/** Aba "Criar": assinantes do Imperador (3 meses / 1 ano) publicam molduras na loja. */
export function CreatorTab({
  isCreator,
  frames,
  profile,
  onSubscribe,
}: {
  isCreator: boolean;
  frames: MyFrame[];
  profile: Profile;
  onSubscribe: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [cropping, setCropping] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState(200);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return toast.error("Imagem recusada", "Use PNG, GIF ou WebP com fundo transparente.");
    if (f.type === "image/gif") {
      if (f.size > MAX_BYTES) return toast.error("GIF muito grande", "O GIF da moldura precisa ter até 1 MB.");
      setFile(f);
    } else setCropping(f);
  };

  const validPrice = Number.isInteger(price) && price >= FRAME_PRICE_MIN && price <= FRAME_PRICE_MAX;
  const yourShare = Math.floor(price * CREATOR_SHARE);

  const submit = async () => {
    if (!file || !name.trim() || !validPrice) return;
    if (file.size > MAX_BYTES) return toast.error("Imagem muito grande", "A moldura precisa ter até 1 MB.");
    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const { data: id, error } = await supabase.rpc("create_frame", {
      p_name: name.trim(),
      p_description: description.trim(),
      p_price: price,
    });
    if (error || typeof id !== "string") {
      setSaving(false);
      return toast.error("Não foi possível criar", friendlyError(error));
    }
    const up = await supabase.storage.from("frames").upload(id, file, { contentType: file.type, cacheControl: "31536000" });
    if (up.error) {
      await supabase.rpc("remove_frame", { p_item: id });
      setSaving(false);
      return toast.error("Falha ao enviar a imagem", "Tente de novo.");
    }
    setSaving(false);
    setFile(null);
    setName("");
    setDescription("");
    if (input.current) input.current.value = "";
    toast.success("Moldura enviada!", "Ela entra na loja assim que for aprovada.");
    router.refresh();
  };

  const remove = async (f: MyFrame) => {
    const msg = f.sales > 0 ? `Tirar "${f.name}" da loja? Quem já comprou continua com ela.` : `Apagar "${f.name}"?`;
    if (!window.confirm(msg)) return;
    setBusy(f.id);
    const { error } = await getSupabaseBrowserClient().rpc("remove_frame", { p_item: f.id });
    setBusy(null);
    if (error) toast.error("Não deu certo", friendlyError(error));
    else {
      toast.success(f.sales > 0 ? "Moldura tirada da loja." : "Moldura apagada.");
      router.refresh();
    }
  };

  if (!isCreator)
    return (
      <div className="rounded-3xl border border-line bg-gradient-to-br from-accent/20 via-surface to-surface p-6 md:p-8">
        <Brush className="h-8 w-8 text-accent" />
        <h2 className="mt-3 font-display text-2xl font-extrabold">Crie molduras e ganhe {COIN_NAME}</h2>
        <p className="mt-2 max-w-lg text-muted">
          Assinantes do <strong className="text-fg">TalkBro Imperador</strong> de 3 meses ou 1 ano podem publicar molduras
          de perfil na loja. A cada venda, <strong className="text-fg">{Math.round(CREATOR_SHARE * 100)}%</strong> do valor vai
          para você.
        </p>
        <Button className="mt-5" onClick={onSubscribe}>
          <Crown className="h-4 w-4" /> Ver planos do Imperador
        </Button>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="grid gap-6 rounded-3xl border border-line bg-surface p-5 md:grid-cols-[1fr_220px]">
        <div className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-extrabold">Nova moldura</h2>
            <p className="text-sm text-muted">
              Imagem quadrada com o meio transparente (onde fica a foto). PNG, WebP ou GIF animado, até 1 MB. Toda moldura passa
              por uma análise rápida antes de entrar na loja.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => input.current?.click()}>
              <ImagePlus className="h-4 w-4" /> {file ? "Trocar imagem" : "Escolher imagem"}
            </Button>
            {file && <span className="truncate text-xs text-muted">{file.name}</span>}
            <input ref={input} type="file" accept={TYPES.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Anel de Estrelas" />
          <Field
            label="Descrição (opcional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            placeholder="Brilha em volta da sua foto"
          />
          <div>
            <Field
              label={`Preço em ${COIN_NAME}`}
              type="number"
              min={FRAME_PRICE_MIN}
              max={FRAME_PRICE_MAX}
              value={Number.isNaN(price) ? "" : price}
              onChange={(e) => setPrice(Math.round(Number(e.target.value)))}
              hint={
                validPrice
                  ? `Você recebe ${formatCoins(yourShare)} por venda (${Math.round(CREATOR_SHARE * 100)}%).`
                  : `Entre ${FRAME_PRICE_MIN} e ${formatCoins(FRAME_PRICE_MAX)}.`
              }
            />
          </div>
          <Button onClick={() => void submit()} loading={saving} disabled={!file || !name.trim() || !validPrice}>
            Enviar para análise
          </Button>
        </div>
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface-2 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-faint">Prévia</p>
          <span className="relative inline-flex">
            <Avatar src={profile.avatar_url} alt="" size={96} />
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element -- prévia local
              <img
                src={preview}
                alt=""
                className="pointer-events-none absolute left-1/2 top-1/2 h-[136%] w-[136%] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain"
              />
            )}
          </span>
          <p className="text-center text-xs text-faint">Assim ela aparece em volta da foto.</p>
        </div>
      </div>

      <section>
        <h3 className="mb-3 font-display text-lg font-extrabold">Suas molduras</h3>
        {frames.length === 0 ? (
          <p className="text-sm text-muted">Você ainda não criou nenhuma moldura.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {frames.map((f) => {
              const st = STATUS[f.status];
              return (
                <li key={f.id} className="flex gap-3 rounded-3xl border border-line bg-surface p-3">
                  <span className="relative m-2 inline-flex shrink-0">
                    <Avatar src={profile.avatar_url} alt="" size={48} />
                    {/* eslint-disable-next-line @next/next/no-img-element -- moldura do criador */}
                    <img
                      src={frameSrc(f.id)}
                      alt=""
                      className="pointer-events-none absolute left-1/2 top-1/2 h-[136%] w-[136%] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold">{f.name}</p>
                      <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", st.cls)}>
                        <st.icon className="h-3 w-3" /> {f.active || f.status !== "approved" ? st.label : "Fora da loja"}
                      </span>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-sm">
                      <Image src={TB_COIN_ICON} alt="" width={14} height={14} /> {formatCoins(f.price)} · {f.sales}{" "}
                      {f.sales === 1 ? "venda" : "vendas"} · ganhou {formatCoins(f.earned)}
                    </p>
                    {f.status === "rejected" && f.reject_reason && (
                      <p className="mt-1 text-xs text-danger">Motivo: {f.reject_reason}</p>
                    )}
                  </div>
                  {(f.active || f.status !== "approved") && (
                    <button
                      type="button"
                      onClick={() => void remove(f)}
                      disabled={busy === f.id}
                      className="self-start rounded-lg p-2 text-faint hover:bg-danger/10 hover:text-danger"
                      aria-label={`Remover ${f.name}`}
                      title={f.sales > 0 ? "Tirar da loja" : "Apagar"}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ImageCropper
        file={cropping}
        shape="square"
        onCancel={() => setCropping(null)}
        onDone={(f) => {
          setCropping(null);
          setFile(f);
        }}
      />
    </div>
  );
}
