import type { CSSProperties } from "react";
import { sanitizeAnim, type CreatorAnim, type CreatorMedia } from "@/lib/creator-anim";
import { cn } from "@/lib/utils";

/** Imagem ou vídeo da criação (vídeo sempre mudo e em loop). */
function Media({ src, media, className, style }: { src: string; media: CreatorMedia; className?: string; style?: CSSProperties }) {
  if (media === "video")
    return (
      <video
        src={src}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden
        className={className}
        style={style}
        disablePictureInPicture
      />
    );
  // eslint-disable-next-line @next/next/no-img-element -- arte enviada por criador (pode ser GIF)
  return <img src={src} alt="" aria-hidden draggable={false} className={className} style={style} />;
}

/**
 * Moldura em volta da foto. Camadas separadas para cada movimento
 * (girar, pulsar, flutuar), assim as animações não brigam entre si.
 */
export function CreatorFrame({ src, media, anim: raw }: { src: string; media: CreatorMedia; anim?: Partial<CreatorAnim> | null }) {
  const a = sanitizeAnim(raw);
  const size = `${a.scale * 100}%`;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 z-[1] -translate-x-1/2 -translate-y-1/2"
      style={{
        width: size,
        height: size,
        filter: a.glow ? `drop-shadow(0 0 ${a.glow / 2}px ${a.glowColor}) drop-shadow(0 0 ${a.glow}px ${a.glowColor})` : undefined,
      }}
    >
      <span
        className="block h-full w-full"
        style={{ animation: a.float ? `tb-float 3s ease-in-out infinite` : undefined, "--tb-float": `${a.float}px` } as CSSProperties}
      >
        <span
          className="block h-full w-full"
          style={
            {
              animation: a.pulse ? `tb-pulse ${a.pulseSec}s ease-in-out infinite` : undefined,
              "--tb-pulse": String(1 + a.pulse),
            } as CSSProperties
          }
        >
          <span
            className="relative block h-full w-full"
            style={{ animation: a.spin ? `tb-spin ${a.spin}s linear infinite${a.spinReverse ? " reverse" : ""}` : undefined }}
          >
            <Media
              src={src}
              media={media}
              className="h-full w-full object-contain"
              style={{ animation: a.hue ? `tb-hue ${a.hue}s linear infinite` : undefined }}
            />
            {a.sparkle && <span className="tb-fx tb-fx-brilhos rounded-full" />}
          </span>
        </span>
      </span>
    </span>
  );
}

/** Efeito de perfil: cobre o cartão inteiro, por baixo do conteúdo. */
export function CreatorEffect({
  src,
  media,
  anim: raw,
  className,
}: {
  src: string;
  media: CreatorMedia;
  anim?: Partial<CreatorAnim> | null;
  className?: string;
}) {
  const a = sanitizeAnim(raw);
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]", className)}>
      <Media
        src={src}
        media={media}
        className="h-full w-full object-cover"
        style={{
          opacity: a.opacity,
          mixBlendMode: a.blend,
          animation: [a.drift ? "tb-drift 18s ease-in-out infinite alternate" : "", a.hue ? `tb-hue ${a.hue}s linear infinite` : ""]
            .filter(Boolean)
            .join(", ") || undefined,
        }}
      />
      {a.sparkle && <span className="tb-fx tb-fx-brilhos" />}
    </span>
  );
}
