-- =====================================================================
-- TalkBro · 0010 · Link personalizado de servidor + ajustes de perfil
-- =====================================================================

-- ---------------------------------------------------------------------
-- Link personalizado (vanity): talkbro.app/invite/{vanity_code}
-- Funciona como um convite permanente e sem limite de usos.
-- ---------------------------------------------------------------------
alter table public.servers
  add column vanity_code extensions.citext unique
    check (vanity_code ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'
           and vanity_code::text not in ('admin', 'api', 'login', 'register', 'talkbro', 'suporte', 'support', 'discover', 'settings', 'home'));

grant update (vanity_code) on public.servers to authenticated;

-- Verifica disponibilidade (para o formulário)
create or replace function public.is_vanity_available(p_code text, p_server uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select lower(p_code) ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'
     and not exists (select 1 from public.servers where lower(vanity_code::text) = lower(p_code) and id is distinct from p_server)
     and not exists (select 1 from public.invitations where code = p_code);
$$;
grant execute on function public.is_vanity_available(text, uuid) to authenticated;

-- Pré-visualização: aceita código de convite ou link personalizado
create or replace function public.get_invite_preview(p_code text)
returns table (
  server_id     uuid,
  name          text,
  description   text,
  icon_url      text,
  banner_url    text,
  member_count  integer,
  is_valid      boolean,
  already_member boolean
) language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.description, s.icon_url, s.banner_url, s.member_count,
         (i.revoked_at is null
          and (i.expires_at is null or i.expires_at > now())
          and (i.max_uses is null or i.uses < i.max_uses)),
         public.is_server_member(s.id)
    from public.invitations i
    join public.servers s on s.id = i.server_id
   where i.code = p_code
  union all
  select s.id, s.name, s.description, s.icon_url, s.banner_url, s.member_count, true, public.is_server_member(s.id)
    from public.servers s
   where lower(s.vanity_code::text) = lower(p_code)
     and not exists (select 1 from public.invitations where code = p_code)
  limit 1;
$$;
grant execute on function public.get_invite_preview(text) to anon, authenticated;

-- Entrada: convite normal ou link personalizado
create or replace function public.join_server_with_invite(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
  v_server uuid;
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into i from public.invitations where code = p_code for update;
  if found then
    v_server := i.server_id;
    if public.is_server_member(v_server, me) then return v_server; end if;
    if i.revoked_at is not null
       or (i.expires_at is not null and i.expires_at <= now())
       or (i.max_uses is not null and i.uses >= i.max_uses) then
      raise exception 'invite_invalid' using errcode = 'P0001';
    end if;
  else
    select id into v_server from public.servers where lower(vanity_code::text) = lower(p_code);
    if v_server is null then raise exception 'invite_not_found' using errcode = 'P0002'; end if;
    if public.is_server_member(v_server, me) then return v_server; end if;
  end if;

  if exists (select 1 from public.server_bans where server_id = v_server and user_id = me) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if (select count(*) from public.server_members where user_id = me) >= 200 then
    raise exception 'server_limit_reached' using errcode = 'P0001';
  end if;

  insert into public.server_members (server_id, user_id) values (v_server, me);
  if i.id is not null then
    update public.invitations set uses = uses + 1 where id = i.id;
  end if;
  return v_server;
end $$;
revoke execute on function public.join_server_with_invite(text) from public, anon;
grant execute on function public.join_server_with_invite(text) to authenticated;

-- ---------------------------------------------------------------------
-- Perfil: pronomes (opcional)
-- ---------------------------------------------------------------------
alter table public.profiles add column pronouns text check (char_length(pronouns) <= 40);
grant update (pronouns) on public.profiles to authenticated;

create index if not exists servers_vanity_idx on public.servers (lower(vanity_code::text));
