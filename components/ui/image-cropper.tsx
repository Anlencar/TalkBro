"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

export type CropShape = "circle" | "square" | "banner";

interface Props {
  file: File | null;
  shape: CropShape;
  onCancel: () => void;
  onDone: (file: File) => void;
}

const OUTPUT: Record<CropShape, { w: number; h: number }> = {
  circle: { w: 512, h: 512 },
  square: { w: 512, h: 512 },
  banner: { w: 1500, h: 500 },
};

/**
 * Recorte de imagem: arraste para escolher a área e use o zoom.
 * Gera uma imagem nova só com a parte escolhida.
 */
export function ImageCropper({ file, shape, onCancel, onDone }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 300, h: 300 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setSrc(url);
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = url;
    setZoom(1);
    setOff({ x: 0, y: 0 });
    return () => {
      URL.revokeObjectURL(url);
      setImg(null);
      setSrc(null);
    };
  }, [file]);

  // Tamanho da janela de recorte (responsivo)
  useEffect(() => {
    if (!file) return;
    const measure = () => {
      const w = Math.min(boxRef.current?.parentElement?.clientWidth ?? 320, shape === "banner" ? 540 : 320);
      setBox({ w, h: shape === "banner" ? Math.round(w / 3) : w });
    };
    const t = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(t);
      window.removeEventListener("resize", measure);
    };
  }, [file, shape]);

  // Escala que faz a imagem cobrir toda a janela
  const base = img ? Math.max(box.w / img.naturalWidth, box.h / img.naturalHeight) : 1;
  const scale = base * zoom;
  const dispW = img ? img.naturalWidth * scale : 0;
  const dispH = img ? img.naturalHeight * scale : 0;

  const clamp = useCallback(
    (o: { x: number; y: number }, w = dispW, h = dispH) => ({
      x: Math.min(0, Math.max(box.w - w, o.x)),
      y: Math.min(0, Math.max(box.h - h, o.y)),
    }),
    [box, dispW, dispH],
  );

  // Centraliza ao carregar / mudar o tamanho
  useEffect(() => {
    if (!img) return;
    setOff({ x: (box.w - img.naturalWidth * base) / 2, y: (box.h - img.naturalHeight * base) / 2 });
    setZoom(1);
  }, [img, box.w, box.h, base]);

  const setZoomAround = (z: number, cx = box.w / 2, cy = box.h / 2) => {
    if (!img) return;
    const nz = Math.min(5, Math.max(1, z));
    const ns = base * nz;
    // mantém o ponto sob o cursor no lugar
    const ix = (cx - off.x) / scale;
    const iy = (cy - off.y) / scale;
    const next = { x: cx - ix * ns, y: cy - iy * ns };
    setZoom(nz);
    setOff(clamp(next, img.naturalWidth * ns, img.naturalHeight * ns));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setOff(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }));
  };
  const onWheel = (e: React.WheelEvent) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    setZoomAround(zoom * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX - r.left, e.clientY - r.top);
  };

  const save = async () => {
    if (!img || !file) return;
    setSaving(true);
    const out = OUTPUT[shape];
    const canvas = document.createElement("canvas");
    canvas.width = out.w;
    canvas.height = out.h;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    // área da imagem original visível na janela
    const sx = -off.x / scale;
    const sy = -off.y / scale;
    const sw = box.w / scale;
    const sh = box.h / scale;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, out.w, out.h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.92));
    const type = blob?.type === "image/webp" ? "image/webp" : "image/png";
    const finalBlob = blob?.type === type ? blob : await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    setSaving(false);
    if (!finalBlob) return;
    const name = file.name.replace(/\.[^.]+$/, "") + (type === "image/webp" ? ".webp" : ".png");
    onDone(new File([finalBlob], name, { type }));
  };

  return (
    <Modal
      open={!!file}
      onClose={onCancel}
      title="Escolha a área da imagem"
      description="Arraste para posicionar e use o zoom."
      className={shape === "banner" ? "max-w-xl" : "max-w-sm"}
    >
      <div className="flex flex-col items-center gap-4">
        <div
          ref={boxRef}
          className={cn(
            "relative touch-none select-none overflow-hidden bg-surface-2",
            shape === "banner" ? "rounded-2xl" : shape === "circle" ? "rounded-2xl" : "rounded-2xl",
            drag.current ? "cursor-grabbing" : "cursor-grab",
          )}
          style={{ width: box.w, height: box.h }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={onWheel}
        >
          {src && img && (
            // eslint-disable-next-line @next/next/no-img-element -- imagem local em edição
            <img
              src={src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute left-0 top-0 max-w-none"
              style={{ width: dispW, height: dispH, transform: `translate(${off.x}px, ${off.y}px)` }}
            />
          )}
          {/* Máscara: escurece o que fica de fora */}
          {shape === "circle" && (
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] ring-2 ring-white/80" />
          )}
          {shape === "square" && (
            <div className="pointer-events-none absolute inset-0 rounded-[28%] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] ring-2 ring-white/80" />
          )}
          {shape === "banner" && <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-inset ring-white/70" />}
        </div>

        <div className="flex w-full max-w-xs items-center gap-2">
          <button type="button" className="rounded-lg p-1.5 text-muted hover:bg-surface-2" onClick={() => setZoomAround(zoom - 0.2)} aria-label="Diminuir zoom">
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="range"
            min={1}
            max={5}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoomAround(Number(e.target.value))}
            className="flex-1 accent-[var(--tb-accent)]"
            aria-label="Zoom"
          />
          <button type="button" className="rounded-lg p-1.5 text-muted hover:bg-surface-2" onClick={() => setZoomAround(zoom + 0.2)} aria-label="Aumentar zoom">
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted hover:bg-surface-2"
            onClick={() => img && (setZoom(1), setOff({ x: (box.w - img.naturalWidth * base) / 2, y: (box.h - img.naturalHeight * base) / 2 }))}
            aria-label="Centralizar"
            title="Centralizar"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        <div className="flex w-full justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => void save()} loading={saving} disabled={!img}>
            Aplicar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
