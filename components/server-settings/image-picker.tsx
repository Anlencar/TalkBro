"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/toaster";
import { IMAGE_TYPES, uploadImage, type UploadBucket } from "@/lib/uploads";
import { cn } from "@/lib/utils";

interface Props {
  label: string;
  hint: string;
  value: string | null;
  bucket: UploadBucket;
  folder: string;
  shape: "square" | "circle" | "banner";
  onChange: (url: string | null) => void;
  fallback?: React.ReactNode;
}

/** Seletor de imagem com prévia (aceita GIF/WebP animados). */
export function ImagePicker({ label, hint, value, bucket, folder, shape, onChange, fallback }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const toast = useToast();

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      onChange(await uploadImage(bucket, folder, file));
    } catch (e) {
      toast.error("Imagem recusada", e instanceof Error ? e.message : undefined);
    } finally {
      setUploading(false);
    }
  };

  const box =
    shape === "banner"
      ? "aspect-[3/1] w-full rounded-2xl"
      : shape === "circle"
        ? "h-24 w-24 rounded-full"
        : "h-24 w-24 rounded-[28px]";

  return (
    <div className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      <div className="flex items-end gap-3">
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className={cn(
            "group relative flex shrink-0 items-center justify-center overflow-hidden border-2 border-dashed border-line bg-surface-2 transition hover:border-accent",
            box,
          )}
          aria-label={`Escolher ${label.toLowerCase()}`}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia; GIFs precisam continuar animados
            <img src={value} alt="" className="h-full w-full object-cover" />
          ) : (
            (fallback ?? <ImagePlus className="h-6 w-6 text-faint" />)
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs font-semibold text-white opacity-0 transition group-hover:opacity-100">
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Trocar"}
          </span>
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-danger hover:bg-danger/10"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remover
          </button>
        )}
      </div>
      <p className="text-xs text-faint">{hint}</p>
      <input
        ref={ref}
        type="file"
        hidden
        accept={IMAGE_TYPES.join(",")}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
