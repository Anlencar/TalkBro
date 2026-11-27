# Configuração do Supabase

## 1. Criar o projeto
1. Em <https://supabase.com/dashboard>, crie um projeto (região mais próxima dos usuários, ex.: São Paulo).
2. Em **Project Settings → API**, copie:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` → `SUPABASE_SERVICE_ROLE_KEY` (**somente servidor / Vercel, nunca no navegador**)

## 2. Aplicar as migrations
Opção A: Supabase CLI (recomendado)
```bash
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase db push          # aplica supabase/migrations/* em ordem
```
Opção B: SQL Editor
Cole e execute cada arquivo de `supabase/migrations/`, **na ordem do nome**.

## 3. Autenticação (Authentication → URL Configuration)
- **Site URL:** `https://seu-dominio.com` (em dev: `http://localhost:3000`)
- **Redirect URLs:**
  - `http://localhost:3000/**`
  - `https://seu-dominio.com/**`
  - `https://*-SEU-TIME.vercel.app/**` (previews da Vercel, opcional)

Em **Authentication → Providers → Email**:
- ✅ Confirm email
- ✅ Secure email change
- Senha mínima: 8; requisitos: *lowercase, uppercase and digits*. É a mesma regra validada no app.

### Templates de e-mail (recomendado)
Por padrão o link usa PKCE (`/auth/callback?code=...`), que só funciona se o e-mail for aberto **no mesmo navegador** do cadastro.
Para funcionar em qualquer dispositivo, troque o link dos templates em **Authentication → Email Templates**:

| Template | Link |
|---|---|
| Confirm signup | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/home` |
| Reset password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password` |
| Change email | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/home` |

### SMTP
O SMTP embutido do Supabase tem limite baixo de envios (para testes). Em produção, configure um SMTP próprio em **Project Settings → Auth → SMTP** (Resend, Postmark, SES etc.).

## 4. Realtime
As mensagens usam **canais privados** do Realtime, com autorização definida na migration `0008_realtime.sql`.
Em **Realtime → Settings**, desative *"Allow public access"* para que apenas canais privados autorizados funcionem.

## 5. Storage
Os buckets (`avatars`, `banners`, `server-assets` e `attachments`, este privado) e suas políticas são criados pela migration `0007_storage.sql`. Não é preciso criar nada manualmente.

## 6. Administrador da plataforma
Nenhum usuário consegue se promover pelo app. Para promover alguém, rode no **SQL Editor**:
```sql
insert into public.platform_admins (user_id)
select id from public.profiles where username = 'SEU_USUARIO';
```

## 7. Testes do banco (local)
```bash
npx supabase start        # requer Docker
npx supabase db reset     # aplica migrations do zero
npm run test:db           # roda supabase/tests/database/*.test.sql (pgTAP)
```
