import Image from "next/image";
import Link from "next/link";

const FEATURES = [
  { src: "/images/illustrations/feature-chat.png", label: "Bate-papo em tempo real" },
  { src: "/images/illustrations/feature-communities.png", label: "Comunidades e servidores" },
  { src: "/images/illustrations/feature-voice.png", label: "Voz e vídeo integrados" },
  { src: "/images/illustrations/feature-fast.png", label: "Rápido e seguro" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      {/* brilho de fundo */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,var(--tb-accent-glow),transparent_55%)] opacity-60"
      />

      {/* Lado da marca (desktop) */}
      <aside className="relative hidden flex-col items-center justify-center gap-10 overflow-hidden border-r border-line bg-[#0b0a12] p-12 lg:flex">
        <Link href="/" aria-label="TalkBro — página inicial">
          <Image
            src="/images/branding/talkbro-logo.png"
            alt="TalkBro — Converse. Faça amigos. Seja parte da comunidade!"
            width={1273}
            height={1095}
            priority
            className="h-auto w-full max-w-lg drop-shadow-[0_0_40px_rgba(139,92,246,0.35)]"
          />
        </Link>
        <ul className="grid w-full max-w-lg grid-cols-2 gap-3">
          {FEATURES.map((f) => (
            <li key={f.label} className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-2.5">
              <Image src={f.src} alt="" width={45} height={25} className="rounded-md" />
              <span className="text-sm font-medium text-[#d9d4ee]">{f.label}</span>
            </li>
          ))}
        </ul>
      </aside>

      {/* Formulário */}
      <main className="flex flex-col items-center justify-center px-5 py-10 sm:px-8">
        <Link href="/" className="mb-8 lg:hidden" aria-label="TalkBro — página inicial">
          <Image
            src="/images/branding/talkbro-logo.png"
            alt="TalkBro"
            width={1273}
            height={1095}
            priority
            className="h-auto w-56 rounded-2xl"
          />
        </Link>
        <div className="w-full max-w-md rounded-3xl border border-line bg-surface/80 p-6 shadow-2xl backdrop-blur sm:p-8 animate-slide-up">
          {children}
        </div>
      </main>
    </div>
  );
}
