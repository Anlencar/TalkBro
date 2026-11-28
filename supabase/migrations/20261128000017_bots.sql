-- =====================================================================
-- TalkBro · 0017 · Bots (portal /desenvolvedor + API por token)
--
-- Segurança:
--   * O bot é uma conta própria (auth.users sem senha, e-mail .invalid):
--     ninguém consegue entrar nela pelo login.
--   * O token só aparece uma vez. No banco fica apenas o SHA-256 do segredo.
--   * Cada chamada da API valida o token e passa a agir COMO o bot
--     (auth.uid() = id do bot): as mesmas permissões de canal, cargos,
--     silenciamento, modo lento e limite de mensagens valem para ele.
--   * Embeds só podem ser gravados por contas de bot.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabela de bots
-- ---------------------------------------------------------------------
create table public.bots (
  id            uuid primary key references public.profiles (id) on delete cascade,
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  description   text not null default '' check (char_length(description) <= 300),
  is_public     boolean not null default false,
  token_hash    text not null,
  rl_window     timestamptz not null default now(),
  rl_count      integer not null default 0,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index bots_owner_idx on public.bots (owner_id);

alter table public.bots enable row level security;
create policy "bots: dono lê" on public.bots for select to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.bots from anon, authenticated;
grant select (id, owner_id, description, is_public, created_at, last_used_at) on public.bots to authenticated;

-- ---------------------------------------------------------------------
-- Embeds (mensagens estilizadas) — só bots
-- ---------------------------------------------------------------------
alter table public.messages add column if not exists embeds jsonb
  check (embeds is null or (jsonb_typeof(embeds) = 'array' and jsonb_array_length(embeds) <= 5
                            and pg_column_size(embeds) <= 16384));

create or replace function public.messages_embeds_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.embeds is not null and not coalesce((select is_bot from public.profiles where id = auth.uid()), false) then
    new.embeds := case when tg_op = 'UPDATE' then old.embeds else null end;
  end if;
  return new;
end $$;
create trigger messages_embeds_guard before insert or update on public.messages
  for each row execute function public.messages_embeds_guard();

-- Bots não recebem pedido de amizade nem DM
create or replace function public.no_bot_targets()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'friendship_requests' then
    if (select is_bot from public.profiles where id = new.receiver_id) then
      raise exception 'bot_target' using errcode = '22023';
    end if;
  elsif (select is_bot from public.profiles where id = new.user_id) then
    raise exception 'bot_target' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger friendship_requests_no_bots before insert on public.friendship_requests
  for each row execute function public.no_bot_targets();
create trigger dm_members_no_bots before insert on public.direct_conversation_members
  for each row execute function public.no_bot_targets();

-- ---------------------------------------------------------------------
-- Portal do desenvolvedor (usuário logado)
-- ---------------------------------------------------------------------
create or replace function public.new_bot_secret()
returns text language sql volatile set search_path = '' as $$
  select encode(extensions.gen_random_bytes(32), 'hex');
$$;
revoke execute on function public.new_bot_secret() from public, anon, authenticated;

create or replace function public.bot_hash(p_secret text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_secret, 'sha256'), 'hex');
$$;
revoke execute on function public.bot_hash(text) from public, anon, authenticated;

create or replace function public.create_bot(p_username text, p_display_name text, p_description text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_secret text := public.new_bot_secret();
  v_user text := trim(coalesce(p_username, ''));
  v_name text := left(nullif(trim(coalesce(p_display_name, '')), ''), 48);
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if (select is_bot from public.profiles where id = me) then raise exception 'forbidden' using errcode = '42501'; end if;
  if (select count(*) from public.bots where owner_id = me) >= 10 then
    raise exception 'bot_limit' using errcode = 'P0001';
  end if;
  if v_user !~ '^[a-zA-Z0-9_.]{3,32}$' then raise exception 'invalid_username' using errcode = '22023'; end if;
  if exists (select 1 from public.profiles where lower(username::text) = lower(v_user)) then
    raise exception 'username_taken' using errcode = '23505';
  end if;
  if char_length(coalesce(p_description, '')) > 300 then raise exception 'invalid_description' using errcode = '22023'; end if;

  -- Conta sem senha e com e-mail inválido de propósito: ninguém entra nela
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'bot-' || replace(v_id::text, '-', '') || '@bots.talkbro.invalid',
          jsonb_build_object('username', v_user, 'display_name', coalesce(v_name, v_user)),
          '{"provider":"bot","providers":["bot"]}'::jsonb, now(), now());

  update public.profiles set is_bot = true, presence = 'online' where id = v_id;
  insert into public.bots (id, owner_id, description, token_hash)
  values (v_id, me, coalesce(trim(p_description), ''), public.bot_hash(v_secret));

  return jsonb_build_object('id', v_id, 'token', v_id::text || '.' || v_secret);
end $$;

create or replace function public.reset_bot_token(p_bot uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_secret text := public.new_bot_secret();
begin
  update public.bots set token_hash = public.bot_hash(v_secret) where id = p_bot and owner_id = auth.uid();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return p_bot::text || '.' || v_secret;
end $$;

create or replace function public.update_bot(p_bot uuid, p_display_name text, p_description text, p_avatar_url text, p_is_public boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bots where id = p_bot and owner_id = auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if char_length(coalesce(p_description, '')) > 300 then raise exception 'invalid_description' using errcode = '22023'; end if;
  if p_avatar_url is not null and (char_length(p_avatar_url) > 1024 or p_avatar_url !~ '^https://') then
    raise exception 'invalid_url' using errcode = '22023';
  end if;
  update public.bots set description = coalesce(trim(p_description), ''), is_public = coalesce(p_is_public, false) where id = p_bot;
  update public.profiles
     set display_name = coalesce(left(nullif(trim(p_display_name), ''), 48), display_name),
         avatar_url = p_avatar_url
   where id = p_bot;
end $$;

create or replace function public.delete_bot(p_bot uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bots where id = p_bot and owner_id = auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from auth.users where id = p_bot; -- perfil, bot e participações vão junto
end $$;

create or replace function public.my_bots()
returns table (id uuid, username text, display_name text, avatar_url text, public_id bigint, description text,
               is_public boolean, created_at timestamptz, last_used_at timestamptz, servers bigint)
language sql stable security definer set search_path = '' as $$
  select b.id, p.username::text, p.display_name, p.avatar_url, p.public_id, b.description, b.is_public, b.created_at,
         b.last_used_at, (select count(*) from public.server_members m where m.user_id = b.id)
    from public.bots b join public.profiles p on p.id = b.id
   where b.owner_id = auth.uid()
   order by b.created_at;
$$;

-- Dados para a página de convite (bot público ou meu)
create or replace function public.bot_invite_info(p_bot uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
                            'description', b.description, 'is_public', b.is_public,
                            'owner', coalesce(o.display_name, o.username::text), 'mine', b.owner_id = auth.uid())
    from public.bots b join public.profiles p on p.id = b.id join public.profiles o on o.id = b.owner_id
   where b.id = p_bot and (b.is_public or b.owner_id = auth.uid());
$$;

-- Servidores onde eu posso adicionar bots
create or replace function public.servers_i_manage()
returns table (id uuid, name text, icon_url text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.icon_url
    from public.servers s join public.server_members m on m.server_id = s.id and m.user_id = auth.uid()
   where public.has_server_permission(s.id, 'manage_server')
   order by s.name;
$$;

create or replace function public.add_bot_to_server(p_bot uuid, p_server uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not exists (select 1 from public.bots where id = p_bot and (is_public or owner_id = me)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.has_server_permission(p_server, 'manage_server') then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.server_bans where server_id = p_server and user_id = p_bot) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if (select count(*) from public.server_members where user_id = p_bot) >= 100 then
    raise exception 'server_limit_reached' using errcode = 'P0001';
  end if;
  insert into public.server_members (server_id, user_id) values (p_server, p_bot) on conflict do nothing;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_bot(text, text, text)', 'public.reset_bot_token(uuid)',
    'public.update_bot(uuid, text, text, text, boolean)', 'public.delete_bot(uuid)', 'public.my_bots()',
    'public.bot_invite_info(uuid)', 'public.servers_i_manage()', 'public.add_bot_to_server(uuid, uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- API do bot (chamada com o token; age como o bot)
-- ---------------------------------------------------------------------
create or replace function public.bot_auth(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_secret text;
  b public.bots;
begin
  begin
    v_id := split_part(coalesce(p_token, ''), '.', 1)::uuid;
  exception when others then
    raise exception 'invalid_token' using errcode = '28000';
  end;
  v_secret := split_part(p_token, '.', 2);
  select * into b from public.bots where id = v_id for update;
  if not found or char_length(v_secret) <> 64 or b.token_hash <> public.bot_hash(v_secret) then
    raise exception 'invalid_token' using errcode = '28000';
  end if;
  -- Limite: 60 chamadas a cada 10 segundos por bot
  if b.rl_window < now() - interval '10 seconds' then
    update public.bots set rl_window = now(), rl_count = 1, last_used_at = now() where id = v_id;
  elsif b.rl_count >= 60 then
    raise exception 'rate_limited' using errcode = 'P0429';
  else
    update public.bots set rl_count = rl_count + 1, last_used_at = now() where id = v_id;
  end if;
  -- A partir daqui, auth.uid() é o bot (só nesta transação)
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  return v_id;
end $$;
revoke execute on function public.bot_auth(text) from public, anon, authenticated;

create or replace function public.bot_user_json(p public.profiles)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'public_id', p.public_id::text, 'username', p.username, 'display_name', p.display_name,
                            'avatar_url', p.avatar_url, 'bot', p.is_bot);
$$;
revoke execute on function public.bot_user_json(public.profiles) from public, anon, authenticated;

create or replace function public.bot_message_json(m public.messages)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'channel_id', m.channel_id,
    'server_id', (select server_id from public.channels where id = m.channel_id),
    'author', (select public.bot_user_json(p) from public.profiles p where p.id = m.author_id),
    'content', m.content, 'embeds', coalesce(m.embeds, '[]'::jsonb), 'reply_to_id', m.reply_to_id,
    'mentions', to_jsonb(m.mentions), 'mention_everyone', m.mention_everyone,
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('file_name', a.file_name, 'content_type', a.content_type,
                                                                 'size', a.size_bytes))
                               from public.message_attachments a where a.message_id = m.id), '[]'::jsonb),
    'edited_at', m.edited_at, 'created_at', m.created_at);
$$;
revoke execute on function public.bot_message_json(public.messages) from public, anon, authenticated;

create or replace function public.bot_api_me(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_bot uuid := public.bot_auth(p_token);
begin
  return (select public.bot_user_json(p) || jsonb_build_object('servers', (select count(*) from public.server_members where user_id = v_bot))
            from public.profiles p where p.id = v_bot);
end $$;

create or replace function public.bot_api_servers(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_bot uuid := public.bot_auth(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'icon_url', s.icon_url,
                                                       'member_count', s.member_count, 'owner_id', s.owner_id) order by s.name)
                     from public.servers s join public.server_members m on m.server_id = s.id
                    where m.user_id = v_bot), '[]'::jsonb);
end $$;

create or replace function public.bot_api_server(p_token text, p_server uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  s public.servers;
begin
  if not public.is_server_member(p_server, v_bot) then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into s from public.servers where id = p_server;
  return jsonb_build_object(
    'id', s.id, 'name', s.name, 'icon_url', s.icon_url, 'member_count', s.member_count, 'owner_id', s.owner_id,
    'channels', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'type', c.type, 'topic', c.topic,
                                                              'category', c.category, 'position', c.position) order by c.position)
                            from public.channels c
                           where c.server_id = p_server and public.has_channel_permission(c.id, 'view_channel', v_bot)), '[]'::jsonb),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'color', r.color, 'position', r.position)
                                        order by r.position desc)
                         from public.roles r where r.server_id = p_server), '[]'::jsonb));
end $$;

create or replace function public.bot_api_members(p_token text, p_server uuid, p_limit integer default 100, p_after uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_bot uuid := public.bot_auth(p_token);
begin
  if not public.is_server_member(p_server, v_bot) then raise exception 'not_found' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(x.j order by x.uid) from (
    select m.user_id as uid,
           jsonb_build_object('user', public.bot_user_json(p), 'nickname', m.nickname, 'joined_at', m.joined_at,
                              'roles', coalesce((select jsonb_agg(mr.role_id) from public.member_roles mr
                                                  where mr.server_id = p_server and mr.user_id = m.user_id), '[]'::jsonb)) as j
      from public.server_members m join public.profiles p on p.id = m.user_id
     where m.server_id = p_server and (p_after is null or m.user_id > p_after)
     order by m.user_id
     limit least(greatest(coalesce(p_limit, 100), 1), 200)) x), '[]'::jsonb);
end $$;

-- Usuário por UUID, ID público (só números) ou @nome
create or replace function public.bot_api_user(p_token text, p_user text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  p public.profiles;
  q text := trim(coalesce(p_user, ''));
begin
  if q ~ '^[0-9a-fA-F-]{36}$' then select * into p from public.profiles where id = q::uuid;
  elsif q ~ '^[0-9]{1,18}$' then select * into p from public.profiles where public_id = q::bigint;
  else select * into p from public.profiles where lower(username::text) = lower(ltrim(q, '@'));
  end if;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return public.bot_user_json(p) || jsonb_build_object(
    'banner_url', p.banner_url, 'bio', p.bio, 'accent_color', p.accent_color, 'pronouns', p.pronouns,
    'premium', coalesce(p.premium_until > now(), false), 'created_at', p.created_at);
end $$;

create or replace function public.bot_api_messages(p_token text, p_channel uuid, p_limit integer default 50,
                                                   p_before uuid default null, p_after uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_ref public.messages;
begin
  if not public.has_channel_permission(p_channel, 'view_channel', v_bot) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_after is not null then
    select * into v_ref from public.messages where id = p_after and channel_id = p_channel;
    return coalesce((select jsonb_agg(public.bot_message_json(m) order by m.created_at, m.id) from (
      select * from public.messages where channel_id = p_channel and (created_at, id) > (v_ref.created_at, v_ref.id)
       order by created_at, id limit v_lim) m), '[]'::jsonb);
  end if;
  if p_before is not null then
    select * into v_ref from public.messages where id = p_before and channel_id = p_channel;
  end if;
  return coalesce((select jsonb_agg(public.bot_message_json(m) order by m.created_at, m.id) from (
    select * from public.messages
     where channel_id = p_channel and (p_before is null or (created_at, id) < (v_ref.created_at, v_ref.id))
     order by created_at desc, id desc limit v_lim) m), '[]'::jsonb);
end $$;

create or replace function public.bot_api_send(p_token text, p_channel uuid, p_content text, p_embeds jsonb default null,
                                               p_reply_to uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  v_type text;
  m public.messages;
begin
  select type::text into v_type from public.channels where id = p_channel;
  if v_type is null or not public.has_channel_permission(p_channel, 'view_channel', v_bot) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_type <> 'text' then raise exception 'not_text_channel' using errcode = '22023'; end if;
  if not public.has_channel_permission(p_channel, 'send_messages', v_bot) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(coalesce(p_content, '')) = 0 and coalesce(jsonb_array_length(p_embeds), 0) = 0 then
    raise exception 'empty_message' using errcode = '22023';
  end if;
  insert into public.messages (channel_id, content, embeds, reply_to_id)
  values (p_channel, coalesce(p_content, ''), nullif(p_embeds, '[]'::jsonb), p_reply_to)
  returning * into m;
  return public.bot_message_json(m);
end $$;

create or replace function public.bot_api_edit(p_token text, p_message uuid, p_content text, p_embeds jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  m public.messages;
begin
  update public.messages
     set content = coalesce(p_content, content),
         embeds = case when p_embeds is null then embeds else nullif(p_embeds, '[]'::jsonb) end
   where id = p_message and author_id = v_bot
  returning * into m;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return public.bot_message_json(m);
end $$;

create or replace function public.bot_api_delete(p_token text, p_message uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  m public.messages;
begin
  select * into m from public.messages where id = p_message;
  if not found or not public.has_channel_permission(m.channel_id, 'view_channel', v_bot) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if m.author_id is distinct from v_bot and not public.has_channel_permission(m.channel_id, 'manage_messages', v_bot) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.messages where id = p_message;
end $$;

create or replace function public.bot_api_react(p_token text, p_message uuid, p_emoji text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  v_channel uuid;
begin
  select channel_id into v_channel from public.messages where id = p_message;
  if v_channel is null or not public.has_channel_permission(v_channel, 'view_channel', v_bot) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.has_channel_permission(v_channel, 'add_reactions', v_bot) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(coalesce(p_emoji, '')) not between 1 and 64 then raise exception 'invalid_emoji' using errcode = '22023'; end if;
  insert into public.message_reactions (message_id, emoji) values (p_message, p_emoji) on conflict do nothing;
end $$;

-- Novas mensagens em todos os canais que o bot enxerga (para o loop do bot).
-- Cursor = "<microssegundos>_<uuid>". Sem cursor: devolve só o cursor atual.
create or replace function public.bot_api_updates(p_token text, p_cursor text default null, p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_bot uuid := public.bot_auth(p_token);
  v_ts timestamptz;
  v_id uuid;
  v_msgs jsonb;
  v_next text;
begin
  if p_cursor is null or p_cursor = '' then
    return jsonb_build_object('messages', '[]'::jsonb,
      'cursor', (extract(epoch from now()) * 1000000)::bigint::text || '_00000000-0000-0000-0000-000000000000');
  end if;
  begin
    v_ts := to_timestamp(split_part(p_cursor, '_', 1)::bigint / 1000000.0);
    v_id := split_part(p_cursor, '_', 2)::uuid;
  exception when others then
    raise exception 'invalid_cursor' using errcode = '22023';
  end;

  with r as (
    select m.id, m.created_at, public.bot_message_json(m) as j
      from public.messages m
      join public.channels c on c.id = m.channel_id
      join public.server_members sm on sm.server_id = c.server_id and sm.user_id = v_bot
     where (m.created_at, m.id) > (v_ts, v_id)
       and m.author_id is distinct from v_bot
       and m.created_at > now() - interval '1 day'
       and public.has_channel_permission(c.id, 'view_channel', v_bot)
     order by m.created_at, m.id
     limit least(greatest(coalesce(p_limit, 50), 1), 100))
  select coalesce(jsonb_agg(r.j order by r.created_at, r.id), '[]'::jsonb),
         (select (extract(epoch from x.created_at) * 1000000)::bigint::text || '_' || x.id::text
            from r x order by x.created_at desc, x.id desc limit 1)
    into v_msgs, v_next
    from r;
  return jsonb_build_object('messages', v_msgs, 'cursor', coalesce(v_next, p_cursor));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.bot_api_me(text)', 'public.bot_api_servers(text)', 'public.bot_api_server(text, uuid)',
    'public.bot_api_members(text, uuid, integer, uuid)', 'public.bot_api_user(text, text)',
    'public.bot_api_messages(text, uuid, integer, uuid, uuid)', 'public.bot_api_send(text, uuid, text, jsonb, uuid)',
    'public.bot_api_edit(text, uuid, text, jsonb)', 'public.bot_api_delete(text, uuid)',
    'public.bot_api_react(text, uuid, text)', 'public.bot_api_updates(text, text, integer)']
  loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
