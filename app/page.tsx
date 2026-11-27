import Image from "next/image";
import Link from "next/link";

const FEATURES = [
  { src: "/images/illustrations/feature-chat.png", title: "Bate-papo em tempo real", text: "Mensagens instantâneas, respostas, reações e menções." },
  { src: "/images/illustrations/feature-communities.png", title: "Comunidades e servidores", text: "Crie seu servidor, organize canais e convide a galera." },
  { src: "/images/illustrations/feature-voice.png", title: "Voz e vídeo integrados", text: "Entre numa sala e converse sem sair do TalkBro." },
  { src: "/images/illustrations/feature-fast.png", title: "Rápido e seguro", text: "Permissões por cargo e canal, moderação e privacidade." },
  { src: "/images/illustrations/feature-all-in-one.png", title: "Tudo em um só lugar", text: "Amigos, DMs, notificações e comunidades juntos." },
];

export default function LandingPage() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#0b0a12] text-[#f5f3ff]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.35),transparent_60%)]"
      />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/images/branding/talkbro-icon.png" alt="" width={40} height={40} className="rounded-xl" priority />
          <span className="font-display text-2xl font-extrabold">
            Talk<span className="text-[#8b5cf6]">Bro</span>
          </span>
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/login" className="rounded-xl px-4 py-2 text-sm font-semibold text-[#d9d4ee] hover:bg-white/5">
            Entrar
          </Link>
          <Link
            href="/register"
            className="rounded-xl bg-[#8b5cf6] px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_-4px_rgba(139,92,246,0.6)] hover:bg-[#7c3aed]"
          >
            Criar conta
          </Link>
        </nav>
      </header>

      <main className="relative mx-auto max-w-6xl px-5 pb-20">
        <section className="flex flex-col items-center pt-6 text-center">
          <Image
            src="/images/branding/talkbro-logo.png"
            alt="TalkBro — Converse. Faça amigos. Seja parte da comunidade!"
            width={1273}
            height={1095}
            priority
            className="h-auto w-full max-w-xl drop-shadow-[0_0_60px_rgba(139,92,246,0.35)] animate-slide-up"
          />
          <p className="mt-6 max-w-2xl text-lg text-[#a19cb5]">
            O lugar para conversar com seus amigos, montar sua comunidade e jogar junto — com texto, voz e vídeo.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/register"
              className="rounded-2xl bg-[#8b5cf6] px-7 py-3.5 text-base font-bold text-white shadow-[0_0_32px_-4px_rgba(139,92,246,0.7)] transition hover:-translate-y-0.5 hover:bg-[#7c3aed]"
            >
              Começar agora — é grátis
            </Link>
            <Link
              href="/login"
              className="rounded-2xl border border-white/10 bg-white/5 px-7 py-3.5 text-base font-bold text-white transition hover:bg-white/10"
            >
              Já tenho conta
            </Link>
          </div>
        </section>

        <section className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Recursos">
          {FEATURES.map((f) => (
            <article key={f.title} className="rounded-2xl border border-white/5 bg-white/[0.03] p-5 transition hover:border-[#8b5cf6]/40">
              <Image src={f.src} alt="" width={90} height={50} className="rounded-lg" />
              <h2 className="mt-4 font-display text-lg font-bold">{f.title}</h2>
              <p className="mt-1 text-sm text-[#a19cb5]">{f.text}</p>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
