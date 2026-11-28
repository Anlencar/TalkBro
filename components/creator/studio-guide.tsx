import Image from "next/image";
import { Ban, Clock, Coins, Film, Gauge, Layers, Lightbulb, Palette, Scissors, Sparkles, Upload, Wand2 } from "lucide-react";
import { CREATOR_LIMITS } from "@/lib/creator-anim";
import { COIN_NAME, CREATOR_SHARE, TB_GIFT_ICON } from "@/lib/shop";

const STEPS = [
  {
    icon: Upload,
    title: "Escolha a arte",
    text: "Pode ser uma foto comum, um PNG com fundo transparente, um GIF ou um vídeo curto. Quanto mais nítida, melhor.",
  },
  {
    icon: Scissors,
    title: "Transforme em moldura",
    text: "Com uma foto comum, use “Anel com a foto”: o estúdio recorta um anel e deixa o meio vazio para a foto do perfil. Ajuste o zoom e a espessura.",
  },
  {
    icon: Palette,
    title: "Dê personalidade",
    text: "Coloque um contorno com a cor do seu estilo e um brilho em volta. Roxo, azul gelo e dourado ficam lindos no tema escuro.",
  },
  {
    icon: Wand2,
    title: "Anime",
    text: "Comece por um pronto (Neon, Mágico, Arco-íris) e depois ajuste: girar, pulsar, flutuar, trocar de cores e estrelinhas.",
  },
  {
    icon: Layers,
    title: "Adicione assets",
    text: "Coloque até 5 imagens extras (PNG, GIF ou WebP) por cima ou por trás da arte: estrelas, raios, um mascote seu. Cada camada tem posição, tamanho e giro próprios, e dá pra arrastar na prévia.",
  },
  {
    icon: Clock,
    title: "Keyframes",
    text: "Na linha do tempo, marque pontos (0%, 50%, 100%…) e escolha em cada um a posição X/Y, o tamanho, a rotação e a visibilidade. A arte ou a camada passa de um ponto ao outro sozinha, em loop.",
  },
  {
    icon: Sparkles,
    title: "Confira e publique",
    text: "Veja na prévia em tamanho grande e pequeno, no fundo claro e escuro. Dê um nome legal, um preço justo e envie para análise.",
  },
];

const TIPS = [
  "Menos é mais: uma animação suave (girar devagar + brilho) fica mais bonita que tudo ligado ao mesmo tempo.",
  "Deixe o meio livre: a moldura não pode cobrir o rosto de quem usa. Anel entre 15% e 30% fica ótimo.",
  "Contraste: contorno claro em arte escura (e vice-versa) aparece bem até nos tamanhos pequenos da lista de membros.",
  "Teste pequeno: olhe a prévia de 40px. Se ainda dá pra entender a moldura, está aprovada.",
  "Vídeo com fundo transparente: exporte em WebM (VP9 com canal alfa). Se for MP4 com fundo preto, use a mistura “Só o claro” nos efeitos.",
  "Animaçãozinha da hora: use um asset por vez com a própria linha do tempo. Ex.: uma estrela que entra de fora (visibilidade 0% → 100%) e outra que gira atrás da arte.",
  "Keyframe em 100% igual ao de 0% deixa o loop sem tranco.",
  "Loop perfeito: GIFs e vídeos que terminam igual ao começo ficam muito mais caprichados.",
  "Efeitos de perfil ficam por cima do cartão: use transparência entre 50% e 85% para não esconder o nome e a bio.",
];

const RULES = [
  "Só arte sua (ou que você tem direito de usar). Nada de personagens, logos ou marcas de outras empresas.",
  "Nada de conteúdo adulto, violento, de ódio ou que exponha outras pessoas.",
  "Sem foto de rosto de outras pessoas sem permissão.",
  "Toda criação passa por uma análise antes de aparecer na loja. Pode ser recusada com o motivo.",
];

export function StudioGuide() {
  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-accent via-accent-strong to-[#2b1470] p-6 text-white shadow-glow md:p-10">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_200px]">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-white/70">Estúdio TalkBro</p>
            <h2 className="mt-2 font-display text-3xl font-extrabold leading-tight md:text-4xl">Crie molduras e efeitos que todo mundo vai querer usar</h2>
            <p className="mt-3 max-w-xl text-white/85">
              Mesmo com uma foto simples dá pra fazer algo animado e bonito. Aqui você aprende o passo a passo, monta a sua criação e vê
              como fica no perfil antes de publicar.
            </p>
            <a
              href="#estudio"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-accent-strong transition hover:scale-[1.02]"
            >
              <Wand2 className="h-4 w-4" /> Ir para o estúdio
            </a>
          </div>
          <Image src={TB_GIFT_ICON} alt="" width={200} height={200} className="mx-auto drop-shadow-2xl" />
        </div>
      </div>

      <section>
        <h2 className="mb-3 font-display text-xl font-extrabold">Passo a passo</h2>
        <ol className="grid gap-3 md:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-3xl border border-line bg-surface p-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <s.icon className="h-5 w-5" />
              </span>
              <p className="mt-3 text-xs font-bold text-faint">PASSO {i + 1}</p>
              <p className="font-semibold">{s.title}</p>
              <p className="mt-1 text-sm text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-3xl border border-line bg-surface p-5">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-extrabold">
            <Lightbulb className="h-5 w-5 text-warning" /> Dicas para ficar daora
          </h2>
          <ul className="space-y-2 text-sm text-muted">
            {TIPS.map((t) => (
              <li key={t} className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                {t}
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-4">
          <section className="rounded-3xl border border-line bg-surface p-5">
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-extrabold">
              <Ban className="h-5 w-5 text-danger" /> Regras
            </h2>
            <ul className="space-y-2 text-sm text-muted">
              {RULES.map((r) => (
                <li key={r} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
                  {r}
                </li>
              ))}
            </ul>
          </section>
          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl border border-line bg-surface p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Gauge className="h-4 w-4 text-accent" /> Limites
              </p>
              <p className="mt-1 text-xs text-muted">
                {CREATOR_LIMITS.pending} em análise por vez · {CREATOR_LIMITS.month} criações a cada 30 dias · {CREATOR_LIMITS.active} à
                venda
              </p>
            </div>
            <div className="rounded-3xl border border-line bg-surface p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Film className="h-4 w-4 text-accent" /> Arquivos
              </p>
              <p className="mt-1 text-xs text-muted">Foto, PNG, GIF, WebP, WebM ou MP4. GIF e vídeo até 4 MB.</p>
            </div>
            <div className="col-span-2 rounded-3xl border border-line bg-surface p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Coins className="h-4 w-4 text-warning" /> Quanto você ganha
              </p>
              <p className="mt-1 text-xs text-muted">
                {Math.round(CREATOR_SHARE * 100)}% de cada venda em {COIN_NAME}. Para vender é preciso ter o TalkBro Imperador de 3 meses ou 1
                ano.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
