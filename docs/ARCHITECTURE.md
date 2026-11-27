# Arquitetura do TalkBro

## Visão geral
```
Navegador ──► Next.js (Vercel)
   │            ├─ Server Components: leituras com a sessão do usuário (RLS aplicada)
   │            ├─ Server Actions: escritas validadas com Zod
   │            └─ Middleware: renova a sessão e protege as rotas
   │
   └──────────► Supabase
                 ├─ Postgres + RLS: a fonte da verdade das permissões
                 ├─ Auth: cadastro, login, verificação, recuperação
                 ├─ Storage: avatares, banners e anexos (privados)
                 └─ Realtime: Broadcast privado, Presence e sinalização WebRTC
```

## Princípios de segurança
1. **Toda autorização vive no banco.** As políticas RLS chamam funções `SECURITY DEFINER`, como `has_channel_permission` e `member_permissions`. A UI usa as permissões só para decidir o que mostrar.
2. **Campos sensíveis são impostos por triggers**, nunca vindos do cliente: `author_id`, `owner_id`, `inviter_id`, `created_at`, menções, `server_id` de denúncias.
3. **Privilégios por coluna:** o usuário só pode dar `UPDATE` nas colunas editáveis, por exemplo o `content` da própria mensagem.
4. **Hierarquia de cargos:** ninguém gerencia cargos iguais ou superiores ao seu, nem concede permissões que não possui. Por isso é impossível se autopromover.
5. **Rate limit no banco:**
   - mensagens: 5 a cada 5 s;
   - solicitações de amizade: 30 por hora;
   - convites: 50 por dia;
   - servidores: 10 por dia;
   - denúncias: 10 por hora;
   - slowmode configurável por canal.
6. **`service_role` só no servidor** (`lib/supabase/admin.ts` importa `server-only`).
7. **XSS:** o React escapa todo o texto. Mensagens nunca são renderizadas como HTML. Links de notificação aceitam apenas caminhos internos. O parâmetro `?next=` passa por `safeNextPath`.

## Permissões
`servers.owner_id` tem tudo. Os demais membros recebem a união das permissões dos seus cargos; o cargo padrão "Membro" é sempre incluído. Em seguida:
- `administrator` libera tudo;
- *overwrites* por canal aplicam primeiro `deny` e depois `allow`;
- canais privados exigem um `allow` de `view_channel`;
- um membro silenciado (`muted_until`) perde `send_messages`, `add_reactions`, `attach_files`, `speak` e `video`.

## Realtime
O banco publica as mudanças com `realtime.broadcast_changes` em **tópicos privados**, autorizados por `can_access_realtime_topic`:

| Tópico | Conteúdo | Quem assina |
|---|---|---|
| `channel:{id}` | mensagens, reações, anexos, digitação | quem tem `view_channel` |
| `dm:{id}` | mensagens diretas, digitação | participantes |
| `server:{id}` | canais, membros, cargos, presença | membros |
| `user:{id}` | notificações, atividade de DMs, amizades, participação | o próprio usuário |
| `voice:{id}` | sinalização WebRTC e presença na sala | quem tem `connect_voice` |

Vantagens em relação a `postgres_changes`: escala melhor (o RLS não é avaliado por assinante a cada linha) e as exclusões chegam filtradas por canal.

Para evitar duplicação, cada mensagem carrega um `client_nonce` (UUID gerado no cliente) com `unique (author_id, client_nonce)`. Um reenvio após falha de rede não cria uma segunda mensagem, e a UI (etapa 3) vai conciliar a versão otimista com a confirmada pelo nonce.

## Voz e vídeo (WebRTC)
- **Topologia:** malha (mesh) P2P. Cada participante conecta com todos os outros. Funciona bem até cerca de 6 pessoas com vídeo, ou cerca de 10 só com áudio.
- **Sinalização:** Broadcast privado no tópico `voice:{channelId}` (offer, answer, ICE candidates) e Presence para a lista de conectados. Não precisa de servidor WebSocket próprio, o que é compatível com a Vercel.
- **STUN:** público, via `NEXT_PUBLIC_STUN_URLS`. Resolve a maioria das redes domésticas.
- **TURN:** **necessário** para cerca de 10–20% dos usuários (NAT simétrico, redes corporativas ou móveis). Configure `TURN_URLS`, `TURN_USERNAME` e `TURN_CREDENTIAL`. As credenciais serão entregues por uma rota do servidor (etapa 6), nunca embutidas no bundle. Provedores possíveis: Metered, Twilio Network Traversal, Cloudflare Calls TURN, ou coturn próprio.
- **Escala futura:** para salas grandes, troque a malha por um SFU (LiveKit, mediasoup, Cloudflare Calls). A sinalização e a autorização por canal continuam as mesmas.

## Estrutura de pastas
```
app/                 rotas (App Router)
  (auth)/            login, cadastro, recuperação, verificação
  (app)/             área autenticada (home, servidores, canais)
  actions/           Server Actions
  auth/              callbacks de e-mail (PKCE e token_hash)
  invite/[code]/     página pública de convite
components/          UI reutilizável (ui/, layout/, auth/, servers/, home/)
hooks/               hooks de cliente (Realtime etc.)
lib/                 supabase/, validation/, permissions, errors, env
services/            consultas do servidor
types/               tipos de domínio
supabase/migrations  schema, RLS, funções, storage, realtime
supabase/tests       testes pgTAP do banco
tests/unit           testes Vitest
public/images        assets oficiais da marca
```
