-- =====================================================================
-- TalkBro · 0001 · Extensões, utilitários, perfis e administradores
-- =====================================================================

create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Utilitário: mantém updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.presence_status as enum ('online', 'idle', 'dnd', 'invisible');

-- ---------------------------------------------------------------------
-- profiles — dados públicos do usuário (1:1 com auth.users)
-- Senhas ficam exclusivamente no Supabase Auth; nada de credencial aqui.
-- ---------------------------------------------------------------------
create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  username       extensions.citext not null unique
                 check (username ~ '^[a-zA-Z0-9_.]{3,32}$'),
  display_name   text check (char_length(display_name) between 1 and 48),
  avatar_url     text check (char_length(avatar_url) <= 1024),
  banner_url     text check (char_length(banner_url) <= 1024),
  accent_color   text check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  bio            text check (char_length(bio) <= 190),
  custom_status  text check (char_length(custom_status) <= 128),
  presence       public.presence_status not null default 'online',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create index profiles_username_prefix_idx on public.profiles (lower(username::text) text_pattern_ops);

-- ---------------------------------------------------------------------
-- user_settings — preferências privadas (somente o dono lê/escreve)
-- ---------------------------------------------------------------------
create table public.user_settings (
  user_id                 uuid primary key references public.profiles (id) on delete cascade,
  theme                   text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  notify_direct_messages  boolean not null default true,
  notify_mentions         boolean not null default true,
  notify_friend_requests  boolean not null default true,
  notify_server_events    boolean not null default true,
  browser_notifications   boolean not null default false,
  allow_dms_from          text not null default 'everyone' check (allow_dms_from in ('everyone', 'friends', 'nobody')),
  updated_at              timestamptz not null default now()
);

create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- platform_admins — administradores da plataforma.
-- Sem políticas de escrita: só pode ser alterada pelo SQL Editor / service_role.
-- Isso impede que qualquer usuário se promova.
-- ---------------------------------------------------------------------
create table public.platform_admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_platform_admin(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = p_user);
$$;

-- ---------------------------------------------------------------------
-- Criação automática do perfil ao cadastrar (username vem do metadata)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_username text := nullif(trim(new.raw_user_meta_data ->> 'username'), '');
  v_display  text := nullif(trim(new.raw_user_meta_data ->> 'display_name'), '');
begin
  if v_username is null or v_username !~ '^[a-zA-Z0-9_.]{3,32}$' then
    raise exception 'invalid_username' using errcode = '22023';
  end if;

  if exists (select 1 from public.profiles where lower(username::text) = lower(v_username)) then
    raise exception 'username_taken' using errcode = '23505';
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, coalesce(left(v_display, 48), v_username));

  insert into public.user_settings (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Checagem de disponibilidade usada pelo formulário de cadastro
create or replace function public.is_username_available(p_username text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_username ~ '^[a-zA-Z0-9_.]{3,32}$'
     and not exists (select 1 from public.profiles where lower(username::text) = lower(p_username));
$$;
grant execute on function public.is_username_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.platform_admins enable row level security;

-- Perfis são visíveis para usuários autenticados (necessário para amigos,
-- membros, menções). Dados privados ficam em user_settings.
create policy "profiles: autenticados leem"
  on public.profiles for select to authenticated using (true);

create policy "profiles: dono edita"
  on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Restringe colunas editáveis (id e created_at são imutáveis)
revoke update on public.profiles from authenticated, anon;
grant update (username, display_name, avatar_url, banner_url, accent_color, bio, custom_status, presence)
  on public.profiles to authenticated;

create policy "user_settings: dono lê"
  on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "user_settings: dono edita"
  on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "platform_admins: próprio registro"
  on public.platform_admins for select to authenticated using (user_id = (select auth.uid()));
