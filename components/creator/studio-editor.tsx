"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Crown, Film, ImagePlus, Moon, Sparkles, Sun, Wand2 } from "lucide-react";
import { ProfileCard } from "@/components/profile/profile-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toaster";
import {
  ANIM_PRESETS,
  compactAnim,
  CREATOR_LIMITS,
  CREATOR_MAX_BYTES,
  CREATOR_TYPES,
  DEFAULT_ANIM,
  mediaOf,
  type Blend,
  type CreatorAnim,
  type CreatorMedia,
} from "@/lib/creator-anim";
import { friendlyError } from "@/lib/errors";
import { COIN_NAME, CREATOR_SHARE, formatCoins, FRAME_PRICE_MAX, FRAME_PRICE_MIN } from "@/lib/shop";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Profile } from "@/types/models";

type Kind = "decoration" | "effect";
type Mode = "asis" | "ring" | "badge";

interface Quota {
  pending: number;
  month: number;
  active: number;
  unlimited: boolean;
  creator: boolean;
}

/* ------------------------------------------------------------------ */
/* Processamento da foto no navegador (canvas)                         */
/* ------------------------------------------------------------------ */

interface PhotoParams {
  mode: Mode;
  zoom: number;
  /** Espessura do anel (fração do raio) */
  thickness: number;
  border: number;
  borderColor: string;
}

async function processPhoto(file: File, kind: Kind, p: PhotoParams): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const W = kind === "effect" ? 900 : 512;
  const H = kind === "effect" ? 1200 : 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";

  // Imagem "cobrindo" a área, com zoom a partir do centro
  const scale = Math.max(W / bmp.width, H / bmp.height) * p.zoom;
  const dw = bmp.width * scale;
  const dh = bmp.height * scale;
  ctx.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh);
  bmp.close();

  if (kind === "decoration" && p.mode !== "asis") {
    const R = W / 2;
    const outer = R - p.border - 2;
    const inner = p.mode === "ring" ? outer * (1 - p.thickness) : outer * 0.74;
    // Mantém só o anel (o meio fica transparente para a foto do perfil)
    ctx.globalCompositeOperation = "destination-in";
    ctx.beginPath();
    ctx.arc(R, R, outer, 0, Math.PI * 2);
    ctx.arc(R, R, inner, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
    ctx.globalCompositeOperation = "source-over";
    if (p.border > 0) {
      ctx.lineWidth = p.border;
      ctx.strokeStyle = p.borderColor;
      ctx.beginPath();
      ctx.arc(R, R, outer + p.border / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(R, R, inner - p.border / 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.mode === "badge") {
      // Selinho com a foto no canto superior direito
      const s = W * 0.3;
      const cx = W - s / 2 - 6;
      const cy = s / 2 + 6;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
      ctx.clip();
      const b2 = await createImageBitmap(file);
      const sc = Math.max(s / b2.width, s / b2.height);
      ctx.drawImage(b2, cx - (b2.width * sc) / 2, cy - (b2.height * sc) / 2, b2.width * sc, b2.height * sc);
      b2.close();
      ctx.restore();
      if (p.border > 0) {
        ctx.lineWidth = p.border;
        ctx.strokeStyle = p.borderColor;
        ctx.beginPath();
        ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível processar a imagem."))), "image/png"),
  );
}

/* ------------------------------------------------------------------ */
/* Pequenos controles                                                  */
/* ------------------------------------------------------------------ */

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-xs font-semibold text-muted">
        {label}
        <span className="text-faint">{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--tb-accent)]"
      />
    </label>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
        active ? "border-accent bg-accent text-white" : "border-line text-muted hover:border-faint hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-4">
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">{step}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                               */
/* ------------------------------------------------------------------ */

export function StudioEditor({ profile, onPublished }: { profile: Profile; onPublished?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("decoration");
  const [file, setFile] = useState<File | null>(null);
  const [media, setMedia] = useState<CreatorMedia>("image");
  const [photo, setPhoto] = useState<PhotoParams>({ mode: "ring", zoom: 1, thickness: 0.22, border: 6, borderColor: "#a855f7" });
  const [output, setOutput] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [anim, setAnim] = useState<CreatorAnim>({ ...DEFAULT_ANIM });
  const [light, setLight] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState(200);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [saving, setSaving] = useState(false);

  const isStatic = !!file && file.type !== "image/gif" && media === "image";

  const loadQuota = useCallback(async () => {
    const { data } = await getSupabaseBrowserClient().rpc("my_creator_quota");
    if (data) setQuota(data as Quota);
  }, []);
  useEffect(() => {
    void loadQuota();
  }, [loadQuota]);

  // Gera a arte final sempre que algo muda (foto parada passa pelo canvas)
  useEffect(() => {
    let cancelled = false;
    if (!file) {
      setOutput(null);
      return;
    }
    if (!isStatic) {
      setOutput(file);
      return;
    }
    const t = setTimeout(() => {
      processPhoto(file, kind, photo)
        .then((b) => !cancelled && setOutput(b))
        .catch(() => !cancelled && toast.error("Imagem", "Não foi possível ler essa imagem."));
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [file, kind, photo, isStatic, toast]);

  useEffect(() => {
    if (!output) return setPreviewUrl(null);
    const url = URL.createObjectURL(output);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [output]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!CREATOR_TYPES.includes(f.type)) return toast.error("Arquivo recusado", "Use PNG, JPG, GIF, WebP, WebM ou MP4.");
    if (f.type.startsWith("image/") && f.type !== "image/gif" && f.size > 15 * 1024 * 1024)
      return toast.error("Arquivo muito grande", "Fotos até 15 MB (elas são reduzidas aqui).");
    if ((f.type === "image/gif" || f.type.startsWith("video/")) && f.size > CREATOR_MAX_BYTES)
      return toast.error("Arquivo muito grande", "GIFs e vídeos precisam ter até 4 MB.");
    setMedia(mediaOf(f.type));
    setFile(f);
    if (f.type.startsWith("video/")) setAnim((a) => ({ ...a, blend: f.type === "video/mp4" ? "screen" : a.blend }));
  };

  const set = <K extends keyof CreatorAnim>(k: K, v: CreatorAnim[K]) => setAnim((a) => ({ ...a, [k]: v }));
  const applyPreset = (p: Partial<CreatorAnim>) =>
    setAnim((a) => ({ ...DEFAULT_ANIM, scale: a.scale, opacity: a.opacity, blend: a.blend, glowColor: a.glowColor, ...p }));

  const validPrice = Number.isInteger(price) && price >= FRAME_PRICE_MIN && price <= FRAME_PRICE_MAX;
  const blocked =
    !!quota &&
    !quota.unlimited &&
    (quota.pending >= CREATOR_LIMITS.pending || quota.month >= CREATOR_LIMITS.month || quota.active >= CREATOR_LIMITS.active);

  const publish = async () => {
    if (!output || !name.trim() || !validPrice) return;
    if (output.size > CREATOR_MAX_BYTES) return toast.error("Arquivo muito grande", "A arte final precisa ter até 4 MB.");
    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const contentType = isStatic ? "image/png" : output.type;
    const { data: id, error } = await supabase.rpc("create_creator_item", {
      p_kind: kind,
      p_name: name.trim(),
      p_description: description.trim(),
      p_price: price,
      p_media: media,
      p_anim: compactAnim(anim),
    });
    if (error || typeof id !== "string") {
      setSaving(false);
      return toast.error("Não foi possível publicar", friendlyError(error));
    }
    const up = await supabase.storage.from("frames").upload(id, output, { contentType, cacheControl: "31536000" });
    setSaving(false);
    if (up.error) {
      await supabase.rpc("remove_frame", { p_item: id });
      return toast.error("Falha ao enviar o arquivo", "Tente de novo.");
    }
    toast.success("Enviado para análise!", "Assim que for aprovado, aparece na loja.");
    setFile(null);
    setName("");
    setDescription("");
    if (input.current) input.current.value = "";
    void loadQuota();
    onPublished?.();
    router.refresh();
  };

  const meta = { media, anim };
  const profileName = profile.display_name || profile.username;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <Section step={1} title="O que você vai criar?">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "decoration", label: "Moldura", hint: "Em volta da foto, em todo lugar" },
                { id: "effect", label: "Efeito de perfil", hint: "Animação por cima do cartão" },
              ] as const
            ).map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setKind(k.id)}
                className={cn(
                  "rounded-2xl border p-3 text-left transition",
                  kind === k.id ? "border-accent bg-accent/10" : "border-line hover:border-faint",
                )}
              >
                <p className="text-sm font-semibold">{k.label}</p>
                <p className="text-xs text-muted">{k.hint}</p>
              </button>
            ))}
          </div>
        </Section>

        <Section step={2} title="Sua arte">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => input.current?.click()}>
              {media === "video" && file ? <Film className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />}
              {file ? "Trocar arquivo" : "Enviar foto, GIF ou vídeo"}
            </Button>
            {file && <span className="max-w-[16rem] truncate text-xs text-muted">{file.name}</span>}
            <input ref={input} type="file" accept={CREATOR_TYPES.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          <p className="mt-2 text-xs text-faint">
            Foto comum (JPG/PNG) vira moldura aqui mesmo. GIF e vídeo (WebM com fundo transparente, ou MP4) até 4 MB.
          </p>

          {isStatic && kind === "decoration" && (
            <div className="mt-4 space-y-3 rounded-2xl bg-surface-2 p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-faint">Transformar a foto</p>
              <div className="flex flex-wrap gap-1.5">
                <Chip active={photo.mode === "ring"} onClick={() => setPhoto((p) => ({ ...p, mode: "ring" }))}>
                  Anel com a foto
                </Chip>
                <Chip active={photo.mode === "badge"} onClick={() => setPhoto((p) => ({ ...p, mode: "badge" }))}>
                  Anel + selinho
                </Chip>
                <Chip active={photo.mode === "asis"} onClick={() => setPhoto((p) => ({ ...p, mode: "asis" }))}>
                  Usar como está (já é PNG transparente)
                </Chip>
              </div>
              {photo.mode !== "asis" && (
                <>
                  <Slider label="Zoom na foto" value={photo.zoom} min={1} max={3} step={0.05} onChange={(v) => setPhoto((p) => ({ ...p, zoom: v }))} format={(v) => `${v.toFixed(1)}x`} />
                  {photo.mode === "ring" && (
                    <Slider
                      label="Espessura do anel"
                      value={photo.thickness}
                      min={0.08}
                      max={0.45}
                      step={0.01}
                      onChange={(v) => setPhoto((p) => ({ ...p, thickness: v }))}
                      format={(v) => `${Math.round(v * 100)}%`}
                    />
                  )}
                  <Slider label="Contorno" value={photo.border} min={0} max={20} step={1} onChange={(v) => setPhoto((p) => ({ ...p, border: v }))} format={(v) => `${v}px`} />
                  <label className="flex items-center gap-2 text-xs font-semibold text-muted">
                    Cor do contorno
                    <input
                      type="color"
                      value={photo.borderColor}
                      onChange={(e) => setPhoto((p) => ({ ...p, borderColor: e.target.value }))}
                      className="h-7 w-10 cursor-pointer rounded border border-line bg-transparent"
                    />
                  </label>
                </>
              )}
            </div>
          )}
          {isStatic && kind === "effect" && (
            <div className="mt-4 rounded-2xl bg-surface-2 p-3">
              <Slider label="Zoom na foto" value={photo.zoom} min={1} max={3} step={0.05} onChange={(v) => setPhoto((p) => ({ ...p, zoom: v }))} format={(v) => `${v.toFixed(1)}x`} />
            </div>
          )}
        </Section>

        <Section step={3} title="Anime">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">Prontos</p>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {ANIM_PRESETS.map((p) => (
              <Chip key={p.id} active={false} onClick={() => applyPreset(p.anim)}>
                {p.label}
              </Chip>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Slider label="Girar (segundos por volta)" value={anim.spin} min={0} max={30} step={1} onChange={(v) => set("spin", v)} format={(v) => (v ? `${v}s` : "parado")} />
            <label className="flex items-center gap-2 self-end pb-1 text-xs font-semibold text-muted">
              <input type="checkbox" checked={anim.spinReverse} onChange={(e) => set("spinReverse", e.target.checked)} />
              Girar ao contrário
            </label>
            <Slider label="Pulsar" value={anim.pulse} min={0} max={0.3} step={0.01} onChange={(v) => set("pulse", v)} format={(v) => (v ? `${Math.round(v * 100)}%` : "não")} />
            <Slider label="Velocidade do pulso" value={anim.pulseSec} min={0.5} max={6} step={0.1} onChange={(v) => set("pulseSec", v)} format={(v) => `${v.toFixed(1)}s`} />
            <Slider label="Flutuar" value={anim.float} min={0} max={12} step={1} onChange={(v) => set("float", v)} format={(v) => (v ? `${v}px` : "não")} />
            <Slider label="Troca de cores" value={anim.hue} min={0} max={30} step={1} onChange={(v) => set("hue", v)} format={(v) => (v ? `${v}s` : "não")} />
            <Slider label="Brilho em volta" value={anim.glow} min={0} max={24} step={1} onChange={(v) => set("glow", v)} format={(v) => (v ? `${v}px` : "não")} />
            <label className="flex items-center gap-2 self-end pb-1 text-xs font-semibold text-muted">
              Cor do brilho
              <input type="color" value={anim.glowColor} onChange={(e) => set("glowColor", e.target.value)} className="h-7 w-10 cursor-pointer rounded border border-line bg-transparent" />
            </label>
            {kind === "decoration" ? (
              <Slider label="Tamanho da moldura" value={anim.scale} min={1.05} max={1.7} step={0.01} onChange={(v) => set("scale", v)} format={(v) => `${Math.round(v * 100)}%`} />
            ) : (
              <>
                <Slider label="Transparência" value={anim.opacity} min={0.15} max={1} step={0.05} onChange={(v) => set("opacity", v)} format={(v) => `${Math.round(v * 100)}%`} />
                <div>
                  <p className="mb-1 text-xs font-semibold text-muted">Mistura</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["normal", "Normal"],
                        ["screen", "Só o claro"],
                        ["lighten", "Clarear"],
                        ["overlay", "Sobrepor"],
                      ] as [Blend, string][]
                    ).map(([b, l]) => (
                      <Chip key={b} active={anim.blend === b} onClick={() => set("blend", b)}>
                        {l}
                      </Chip>
                    ))}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-muted">
                  <input type="checkbox" checked={anim.drift} onChange={(e) => set("drift", e.target.checked)} />
                  Movimento lento de fundo
                </label>
              </>
            )}
            <label className="flex items-center gap-2 text-xs font-semibold text-muted">
              <input type="checkbox" checked={anim.sparkle} onChange={(e) => set("sparkle", e.target.checked)} />
              <Sparkles className="h-3.5 w-3.5" /> Estrelinhas piscando
            </label>
          </div>
        </Section>

        <Section step={4} title="Publique na loja">
          {quota && !quota.creator ? (
            <div className="rounded-2xl bg-accent/10 p-4 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                <Crown className="h-4 w-4 text-warning" /> Para vender, assine o Imperador de 3 meses ou 1 ano.
              </p>
              <p className="mt-1 text-muted">Você pode testar tudo aqui à vontade. Para publicar e ganhar {COIN_NAME}, precisa da assinatura.</p>
              <a href="/shop?tab=premium" className="mt-2 inline-block font-semibold text-accent hover:underline">
                Ver planos →
              </a>
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={kind === "effect" ? "Chuva de Estrelas" : "Anel Galáctico"} />
              <Field label="Descrição (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} placeholder="O que deixa ela especial?" />
              <Field
                label={`Preço em ${COIN_NAME}`}
                type="number"
                min={FRAME_PRICE_MIN}
                max={FRAME_PRICE_MAX}
                value={Number.isNaN(price) ? "" : price}
                onChange={(e) => setPrice(Math.round(Number(e.target.value)))}
                hint={
                  validPrice
                    ? `Você recebe ${formatCoins(Math.floor(price * CREATOR_SHARE))} por venda (${Math.round(CREATOR_SHARE * 100)}%).`
                    : `Entre ${FRAME_PRICE_MIN} e ${formatCoins(FRAME_PRICE_MAX)}.`
                }
              />
              {quota && !quota.unlimited && (
                <p className="text-xs text-faint">
                  Limites: {quota.pending}/{CREATOR_LIMITS.pending} em análise · {quota.month}/{CREATOR_LIMITS.month} criações nos últimos 30 dias ·{" "}
                  {quota.active}/{CREATOR_LIMITS.active} à venda
                </p>
              )}
              {blocked && <p className="text-sm text-warning">Você atingiu um dos limites de criação. Aguarde a análise ou tire algo da loja.</p>}
              <Button onClick={() => void publish()} loading={saving} disabled={!output || !name.trim() || !validPrice || blocked}>
                <Wand2 className="h-4 w-4" /> Enviar para análise
              </Button>
            </div>
          )}
        </Section>
      </div>

      {/* Prévia ao vivo */}
      <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold uppercase tracking-wide text-faint">Prévia ao vivo</p>
          <button
            type="button"
            onClick={() => setLight((l) => !l)}
            className="flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-fg"
          >
            {light ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />} Fundo {light ? "escuro" : "claro"}
          </button>
        </div>
        <div className={cn("flex items-end justify-center gap-8 rounded-3xl p-8", light ? "bg-zinc-100" : "bg-surface-2")}>
          {kind === "decoration" ? (
            <>
              <Avatar src={profile.avatar_url} alt="" size={112} decorationSrc={previewUrl} decorationMeta={meta} />
              <Avatar src={profile.avatar_url} alt="" size={40} decorationSrc={previewUrl} decorationMeta={meta} />
            </>
          ) : (
            <p className="text-center text-xs text-muted">O efeito aparece no cartão abaixo.</p>
          )}
        </div>
        <ProfileCard
          p={{
            name: profileName,
            username: profile.username,
            avatarUrl: profile.avatar_url,
            bannerUrl: profile.banner_url,
            accentColor: profile.accent_color,
            bio: profile.bio ?? "Assim o seu perfil aparece quando alguém clica em você.",
            pronouns: profile.pronouns,
            customStatus: profile.custom_status,
            presence: "online",
            decorationSrc: kind === "decoration" ? previewUrl : null,
            decorationMeta: meta,
            effectSrc: kind === "effect" ? previewUrl : null,
            effectMeta: meta,
          }}
        />
        {!file && <p className="text-center text-xs text-faint">Envie uma arte para ver a prévia.</p>}
      </aside>
    </div>
  );
}
