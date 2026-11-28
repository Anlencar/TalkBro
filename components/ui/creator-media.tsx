import type { CSSProperties } from "react";
import { keyframesCss, sanitizeAnim, type CreatorAnim, type CreatorMedia, type Layer } from "@/lib/creator-anim";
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
 * Camadas comuns: posição base (X/Y, zoom) e linha do tempo (keyframes).
 * O CSS dos keyframes só tem números já limitados (ver keyframesCss).
 */
function Positioned({ a, zoom, children }: { a: CreatorAnim; zoom?: number; children: React.ReactNode }) {
  const kf = keyframesCss(a.keys);
  return (
    <span
      className="relative block h-full w-full"
      style={{ transform: `translate(${a.x}%, ${a.y}%)${zoom && zoom !== 1 ? ` scale(${zoom})` : ""}` }}
    >
      {kf && <style dangerouslySetInnerHTML={{ __html: kf.css }} />}
      <span
        className="block h-full w-full"
        style={{ animation: kf ? `${kf.name} ${a.keyDur}s ${a.keyEase} infinite` : undefined }}
      >
        {children}
      </span>
    </span>
  );
}

/** Um asset extra: posição em % da área, tamanho, rotação, giro e linha do tempo próprios. */
function LayerView({ l, src }: { l: Layer; src: string }) {
  const kf = keyframesCss(l.keys);
  return (
    <span
      className="pointer-events-none absolute block"
      style={{
        left: `${50 + l.x}%`,
        top: `${50 + l.y}%`,
        width: `${l.size * 100}%`,
        transform: `translate(-50%, -50%) rotate(${l.r}deg)`,
        opacity: l.o,
      }}
    >
      {kf && <style dangerouslySetInnerHTML={{ __html: kf.css }} />}
      <span className="block" style={{ animation: kf ? `${kf.name} ${l.keyDur}s ${l.keyEase} infinite` : undefined }}>
        <span className="block" style={{ animation: l.spin ? `tb-spin ${l.spin}s linear infinite` : undefined }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- asset enviado pelo criador (pode ser GIF) */}
          <img src={src} alt="" aria-hidden draggable={false} className="block h-auto w-full" />
        </span>
      </span>
    </span>
  );
}

function Layers({ a, src, layerSrcs, front }: { a: CreatorAnim; src: string; layerSrcs?: (string | null)[]; front: boolean }) {
  return (
    <>
      {a.layers
        .filter((l) => l.front === front)
        .map((l) => {
          const ls = layerSrcs ? layerSrcs[l.n - 1] : `${src}__${l.n}`;
          return ls ? <LayerView key={l.n} l={l} src={ls} /> : null;
        })}
    </>
  );
}

/**
 * Moldura em volta da foto. Camadas separadas para cada movimento
 * (girar, pulsar, flutuar), assim as animações não brigam entre si.
 */
export function CreatorFrame({
  src,
  media,
  anim: raw,
  layerSrcs,
}: {
  src: string;
  media: CreatorMedia;
  anim?: Partial<CreatorAnim> | null;
  /** Prévia local das camadas (índice = n - 1) */
  layerSrcs?: (string | null)[];
}) {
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
      <Layers a={a} src={src} layerSrcs={layerSrcs} front={false} />
      <Positioned a={a}>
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
      </Positioned>
      <Layers a={a} src={src} layerSrcs={layerSrcs} front />
    </span>
  );
}

/** Efeito de perfil: cobre o cartão inteiro, por baixo do conteúdo. */
export function CreatorEffect({
  src,
  media,
  anim: raw,
  className,
  layerSrcs,
}: {
  src: string;
  media: CreatorMedia;
  anim?: Partial<CreatorAnim> | null;
  className?: string;
  layerSrcs?: (string | null)[];
}) {
  const a = sanitizeAnim(raw);
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]", className)}>
      <Layers a={a} src={src} layerSrcs={layerSrcs} front={false} />
      <Positioned a={a} zoom={a.zoom}>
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
      </Positioned>
      <Layers a={a} src={src} layerSrcs={layerSrcs} front />
      {a.sparkle && <span className="tb-fx tb-fx-brilhos" />}
    </span>
  );
}
