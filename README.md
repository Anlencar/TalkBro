# TalkBro 🐧👑

**Converse. Faça amigos. Seja parte da comunidade!**

Plataforma de comunicação com servidores, canais, mensagens em tempo real, DMs, voz e vídeo.
Stack: Next.js 15 (App Router) + TypeScript + Tailwind CSS 4 + Supabase (Postgres, Auth, Storage, Realtime) + Vercel.

> Arquitetura e modelo de segurança: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
> Configuração do Supabase: [`docs/SUPABASE.md`](docs/SUPABASE.md)

---

## Status do desenvolvimento

O projeto é construído em etapas. Esta tabela mostra **o que já funciona de ponta a ponta** e o que existe só no banco.

| Etapa | Escopo | Estado |
|---|---|---|
| 1 | Estrutura, marca, banco completo com RLS, autenticação, layout principal | ✅ Concluída |
| 2 | Servidores, convites, canais, cargos e permissões (UI de gestão) | 🟡 Banco pronto. UI: criar servidor, convidar, entrar por convite e sair já funcionam; faltam a gestão de canais e cargos e as configurações do servidor |
| 3 | Mensagens em tempo real (anexos, reações, respostas, menções, fixadas, leitura) e DMs | ✅ Concluída |
| 4 | Amigos, bloqueios, notificações e perfis | 🟡 Banco pronto; UI pendente |
| 5 | Moderação, denúncias, painel admin e descoberta | 🟡 Banco pronto; UI pendente |
| 6 | Voz e vídeo (WebRTC), testes E2E e deploy | 🟡 Voz e vídeo funcionando (malha P2P, até 8 pessoas); TURN precisa ser configurado para redes restritivas; testes E2E pendentes |

Telas de etapas futuras mostram um aviso claro. Nenhuma funcionalidade é simulada com dados falsos.

---

## Rodando localmente

Pré-requisitos: Node 20.9+, npm, e um projeto Supabase (nuvem) **ou** Docker para o Supabase local.

```bash
npm install
cp .env.example .env.local        # preencha com as chaves do Supabase
```

**Supabase na nuvem:** siga [`docs/SUPABASE.md`](docs/SUPABASE.md) para aplicar as migrations e configurar o Auth.

**Supabase local (Docker):**
```bash
npx supabase start                 # mostra URL e anon key locais
npx supabase db reset              # aplica as migrations
# e-mails de verificação: http://localhost:54324 (Inbucket)
```

```bash
npm run dev                        # http://localhost:3000
```

## Testes

```bash
npm test            # Vitest: validação, permissões, erros, parsing de convites
npm run test:db     # pgTAP: RLS e regras do banco (requer `supabase start`)
npm run typecheck   # TypeScript
npm run lint
```

**Cobertura atual dos testes do banco** (`supabase/tests/database`):
- cadastro e unicidade de username;
- criação de servidor com canais e cargos padrão;
- isolamento entre não-membros e membros;
- convites com limite de uso;
- bloqueio de autopromoção a administrador;
- menções e notificações;
- silenciamento;
- amizades;
- DMs restritas aos participantes;
- contagem de não lidas;
- bloqueios;
- autorização de tópicos Realtime;
- hierarquia de moderação e banimento.

## Deploy na Vercel

1. Suba o repositório para o GitHub.
2. Na Vercel, clique em **Add New → Project**, importe o repositório e mantenha o framework *Next.js*.
3. Em **Settings → Environment Variables**, cadastre:

| Variável | Ambiente | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | All | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | All | pública por design; a proteção vem do RLS |
| `NEXT_PUBLIC_SITE_URL` | Production | ex.: `https://talkbro.app` |
| `SUPABASE_SERVICE_ROLE_KEY` | Production/Preview | **secreta**, nunca use `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_STUN_URLS` | All | já tem um padrão |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` | Production | necessárias para chamadas em redes restritivas |

4. Faça o deploy.
5. No Supabase, adicione o domínio da Vercel em **Authentication → URL Configuration** (Site URL e Redirect URLs).
6. **Domínio próprio:** Vercel → **Settings → Domains** → adicione o domínio e configure o DNS indicado. Depois atualize `NEXT_PUBLIC_SITE_URL` e as URLs do Supabase.

O app não usa banco local nem servidor WebSocket próprio. Todo o tempo real passa pelo Supabase Realtime, o que é compatível com as funções serverless da Vercel.

## Identidade visual

Todos os assets foram recortados do material oficial enviado (`TalkBro__Converse_e_Conecte-se.png`), sem redesenho:

| Arquivo | Uso |
|---|---|
| `public/images/branding/talkbro-logo.png` | Login, cadastro, recuperação de senha, landing |
| `public/images/branding/talkbro-icon*.png`, `app/icon.png`, `app/apple-icon.png`, `app/favicon.ico` | Favicon, PWA, botão "Início" da barra de servidores |
| `public/images/branding/talkbro-avatar-default.png` | Avatar padrão e boas-vindas |
| `public/images/branding/talkbro-mascot-head.png` | Estados vazios, convite inválido, verificação de e-mail |
| `public/images/illustrations/feature-*.png` | Recursos na landing e nas telas de autenticação |

O ícone do Discord presente na imagem original **não foi usado** (marca de terceiros).
Os arquivos têm resolução baixa (cerca de 190 px) e fundo escuro embutido. Substitua-os pelos originais em alta resolução, mantendo os mesmos nomes.
