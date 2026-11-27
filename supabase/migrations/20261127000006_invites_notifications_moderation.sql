-- =====================================================================
-- TalkBro · 0006 · Convites, notificações, moderação e denúncias
-- =====================================================================

-- ---------------------------------------------------------------------
-- Convites
-- ---------------------------------------------------------------------
create or replace function public.generate_invite_code(p_len integer default 8)
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(p_len);
  result text := '';
begin
  for i in 0 .. p_len - 1 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return result;
end $$;

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique default public.generate_invite_code(),
  server_id   uuid not null references public.servers (id) on delete cascade,
  inviter_id  uuid references public.profiles (id) on delete set null,
  max_uses    integer check (max_uses between 1 and 1000),
  uses        integer not null default 0,
  expires_at  timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index invitations_server_idx on public.invitations (server_id, created_at desc);
create index invitations_inviter_idx on public.invitations (inviter_id, created_at desc);

create or replace function public.invitations_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.inviter_id := auth.uid();
  new.uses := 0;
  new.revoked_at := null;
  new.code := public.generate_invite_code();
  new.created_at := now();
  if new.expires_at is not null and (new.expires_at <= now() or new.expires_at > now() + interval '30 days') then
    raise exception 'invalid_expiration' using errcode = '22023';
  end if;
  if (select count(*) from public.invitations
       where inviter_id = new.inviter_id and created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  return new;
end $$;

create trigger invitations_validate before insert on public.invitations
  for each row execute function public.invitations_before_insert();

-- Pré-visualização pública de um convite (página /invite/[code])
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
   where i.code = p_code;
$$;
grant execute on function public.get_invite_preview(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Notificações
-- ---------------------------------------------------------------------
create type public.notification_type as enum (
  'direct_message', 'mention', 'friend_request', 'friend_accepted', 'server_invite', 'server_event'
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        public.notification_type not null,
  title       text not null check (char_length(title) <= 120),
  body        text check (char_length(body) <= 280),
  link        text check (link ~ '^/'),         -- somente links internos
  actor_id    uuid references public.profiles (id) on delete set null,
  server_id   uuid references public.servers (id) on delete cascade,
  data        jsonb not null default '{}',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

-- Cria notificação respeitando as preferências do usuário (uso interno)
create or replace function public.create_notification(
  p_user uuid, p_type public.notification_type, p_title text, p_body text,
  p_link text, p_actor uuid, p_server uuid default null, p_data jsonb default '{}'
) returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.user_settings;
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_actor is not null and public.is_blocked_between(p_user, p_actor) then return; end if;

  select * into s from public.user_settings where user_id = p_user;
  if found and (
       (p_type = 'direct_message' and not s.notify_direct_messages)
    or (p_type = 'mention' and not s.notify_mentions)
    or (p_type in ('friend_request', 'friend_accepted') and not s.notify_friend_requests)
    or (p_type in ('server_event', 'server_invite') and not s.notify_server_events)
  ) then
    return;
  end if;

  insert into public.notifications (user_id, type, title, body, link, actor_id, server_id, data)
  values (p_user, p_type, left(p_title, 120), left(p_body, 280), p_link, p_actor, p_server, coalesce(p_data, '{}'));
end $$;
revoke execute on function public.create_notification(uuid, public.notification_type, text, text, text, uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.display_name_of(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(display_name, username::text) from public.profiles where id = p_user;
$$;

-- Menções em canais
create or replace function public.notify_mentions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid;
  v_server  uuid;
  v_channel text;
begin
  if cardinality(new.mentions) = 0 then return null; end if;
  select c.server_id, c.name into v_server, v_channel from public.channels c where c.id = new.channel_id;
  foreach v_uid in array new.mentions loop
    if public.has_channel_permission(new.channel_id, 'view_channel', v_uid) then
      perform public.create_notification(
        v_uid, 'mention',
        public.display_name_of(new.author_id) || ' mencionou você em #' || v_channel,
        left(new.content, 140),
        '/servers/' || v_server || '/channels/' || new.channel_id || '?m=' || new.id,
        new.author_id, v_server, jsonb_build_object('message_id', new.id, 'channel_id', new.channel_id));
    end if;
  end loop;
  return null;
end $$;

create trigger messages_notify_mentions after insert on public.messages
  for each row execute function public.notify_mentions();

-- Mensagens privadas
create or replace function public.notify_direct_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_other uuid := public.dm_other_member(new.conversation_id, new.author_id);
begin
  perform public.create_notification(
    v_other, 'direct_message',
    'Nova mensagem de ' || public.display_name_of(new.author_id),
    left(new.content, 140),
    '/dm/' || new.conversation_id,
    new.author_id, null, jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id));
  return null;
end $$;

create trigger direct_messages_notify after insert on public.direct_messages
  for each row execute function public.notify_direct_message();

-- Amizades
create or replace function public.notify_friend_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.create_notification(
      new.receiver_id, 'friend_request',
      public.display_name_of(new.sender_id) || ' enviou uma solicitação de amizade',
      null, '/friends?tab=pending', new.sender_id, null, jsonb_build_object('request_id', new.id));
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.create_notification(
      new.sender_id, 'friend_accepted',
      public.display_name_of(new.receiver_id) || ' aceitou sua solicitação de amizade',
      null, '/friends', new.receiver_id, null, '{}');
  end if;
  return null;
end $$;

create trigger friendship_requests_notify after insert or update on public.friendship_requests
  for each row execute function public.notify_friend_request();

-- Enviar um convite de servidor para um usuário (gera notificação)
create or replace function public.send_server_invite(p_invitation uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
  v_name text;
begin
  select * into i from public.invitations where id = p_invitation;
  if not found or i.inviter_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_blocked_between(auth.uid(), p_user) then raise exception 'blocked' using errcode = '42501'; end if;
  select name into v_name from public.servers where id = i.server_id;
  perform public.create_notification(
    p_user, 'server_invite',
    public.display_name_of(auth.uid()) || ' convidou você para ' || v_name,
    null, '/invite/' || i.code, auth.uid(), i.server_id, jsonb_build_object('code', i.code));
end $$;
revoke execute on function public.send_server_invite(uuid, uuid) from public, anon;
grant execute on function public.send_server_invite(uuid, uuid) to authenticated;

create or replace function public.mark_all_notifications_read()
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;
revoke execute on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- ---------------------------------------------------------------------
-- Moderação
-- ---------------------------------------------------------------------
create type public.moderation_action_type as enum (
  'kick', 'ban', 'unban', 'mute', 'unmute', 'delete_message', 'report_resolved', 'platform_suspend', 'platform_unsuspend'
);

create table public.moderation_actions (
  id                 uuid primary key default gen_random_uuid(),
  server_id          uuid references public.servers (id) on delete cascade,  -- null = ação da plataforma
  moderator_id       uuid references public.profiles (id) on delete set null,
  target_user_id     uuid references public.profiles (id) on delete set null,
  target_message_id  uuid,
  action             public.moderation_action_type not null,
  reason             text check (char_length(reason) <= 512),
  expires_at         timestamptz,
  metadata           jsonb not null default '{}',
  created_at         timestamptz not null default now()
);
create index moderation_actions_server_idx on public.moderation_actions (server_id, created_at desc);
create index moderation_actions_target_idx on public.moderation_actions (target_user_id, created_at desc);

create or replace function public.log_moderation(
  p_server uuid, p_target uuid, p_action public.moderation_action_type,
  p_reason text, p_message uuid default null, p_expires timestamptz default null, p_meta jsonb default '{}'
) returns void language sql security definer set search_path = '' as $$
  insert into public.moderation_actions (server_id, moderator_id, target_user_id, target_message_id, action, reason, expires_at, metadata)
  values (p_server, auth.uid(), p_target, p_message, p_action, left(p_reason, 512), p_expires, coalesce(p_meta, '{}'));
$$;
revoke execute on function public.log_moderation(uuid, uuid, public.moderation_action_type, text, uuid, timestamptz, jsonb) from public, anon, authenticated;

-- Valida autoridade do moderador sobre o alvo (permissão + hierarquia)
create or replace function public.assert_can_moderate(p_server uuid, p_target uuid, p_perm public.permission)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_target = auth.uid() then raise exception 'cannot_target_self' using errcode = '42501'; end if;
  if public.is_server_owner(p_server, p_target) then raise exception 'cannot_target_owner' using errcode = '42501'; end if;
  if not public.has_server_permission(p_server, p_perm) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.member_top_position(p_server, p_target) >= public.member_top_position(p_server) then
    raise exception 'role_hierarchy' using errcode = '42501';
  end if;
end $$;

create or replace function public.kick_member(p_server uuid, p_user uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_server, p_user, 'kick_members');
  delete from public.server_members where server_id = p_server and user_id = p_user;
  if not found then raise exception 'not_member' using errcode = 'P0002'; end if;
  perform public.log_moderation(p_server, p_user, 'kick', p_reason);
  perform public.create_notification(p_user, 'server_event',
    'Você foi removido de ' || (select name from public.servers where id = p_server),
    p_reason, '/', null, p_server, '{}');
end $$;

create or replace function public.ban_member(p_server uuid, p_user uuid, p_reason text default null, p_delete_hours integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_server, p_user, 'ban_members');
  insert into public.server_bans (server_id, user_id, banned_by, reason)
  values (p_server, p_user, auth.uid(), left(p_reason, 512))
  on conflict (server_id, user_id) do update set reason = excluded.reason, banned_by = excluded.banned_by, created_at = now();
  delete from public.server_members where server_id = p_server and user_id = p_user;
  if p_delete_hours > 0 then
    -- evita um registro de auditoria por mensagem apagada no banimento
    perform set_config('talkbro.bulk_delete', 'on', true);
    delete from public.messages m using public.channels c
     where c.id = m.channel_id and c.server_id = p_server and m.author_id = p_user
       and m.created_at > now() - make_interval(hours => least(p_delete_hours, 168));
  end if;
  perform public.log_moderation(p_server, p_user, 'ban', p_reason, null, null,
    jsonb_build_object('deleted_hours', p_delete_hours));
end $$;

create or replace function public.unban_member(p_server uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_server_permission(p_server, 'ban_members') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.server_bans where server_id = p_server and user_id = p_user;
  perform public.log_moderation(p_server, p_user, 'unban', null);
end $$;

create or replace function public.mute_member(p_server uuid, p_user uuid, p_minutes integer, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz;
begin
  perform public.assert_can_moderate(p_server, p_user, 'mute_members');
  if p_minutes is null or p_minutes < 1 or p_minutes > 40320 then  -- máx. 28 dias
    raise exception 'invalid_duration' using errcode = '22023';
  end if;
  v_until := now() + make_interval(mins => p_minutes);
  update public.server_members set muted_until = v_until where server_id = p_server and user_id = p_user;
  if not found then raise exception 'not_member' using errcode = 'P0002'; end if;
  perform public.log_moderation(p_server, p_user, 'mute', p_reason, null, v_until);
  perform public.create_notification(p_user, 'server_event',
    'Você foi silenciado em ' || (select name from public.servers where id = p_server),
    p_reason, '/servers/' || p_server, null, p_server, '{}');
end $$;

create or replace function public.unmute_member(p_server uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_server, p_user, 'mute_members');
  update public.server_members set muted_until = null where server_id = p_server and user_id = p_user;
  perform public.log_moderation(p_server, p_user, 'unmute', null);
end $$;

revoke execute on function public.kick_member(uuid, uuid, text) from public, anon;
revoke execute on function public.ban_member(uuid, uuid, text, integer) from public, anon;
revoke execute on function public.unban_member(uuid, uuid) from public, anon;
revoke execute on function public.mute_member(uuid, uuid, integer, text) from public, anon;
revoke execute on function public.unmute_member(uuid, uuid) from public, anon;
grant execute on function public.kick_member(uuid, uuid, text) to authenticated;
grant execute on function public.ban_member(uuid, uuid, text, integer) to authenticated;
grant execute on function public.unban_member(uuid, uuid) to authenticated;
grant execute on function public.mute_member(uuid, uuid, integer, text) to authenticated;
grant execute on function public.unmute_member(uuid, uuid) to authenticated;

-- Registra exclusão de mensagem feita por moderador
create or replace function public.log_message_moderation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and old.author_id is distinct from auth.uid()
     and coalesce(current_setting('talkbro.bulk_delete', true), '') <> 'on'
     -- ignora exclusões em cascata (canal/servidor sendo apagado)
     and exists (select 1 from public.channels where id = old.channel_id) then
    perform public.log_moderation(
      (select server_id from public.channels where id = old.channel_id),
      old.author_id, 'delete_message', null, old.id, null,
      jsonb_build_object('channel_id', old.channel_id, 'excerpt', left(old.content, 200)));
  end if;
  return null;
end $$;

create trigger messages_log_moderation after delete on public.messages
  for each row execute function public.log_message_moderation();

-- ---------------------------------------------------------------------
-- Entrada em servidores
-- ---------------------------------------------------------------------
create or replace function public.join_server_with_invite(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into i from public.invitations where code = p_code for update;
  if not found then raise exception 'invite_not_found' using errcode = 'P0002'; end if;

  if public.is_server_member(i.server_id, me) then return i.server_id; end if;

  if i.revoked_at is not null
     or (i.expires_at is not null and i.expires_at <= now())
     or (i.max_uses is not null and i.uses >= i.max_uses) then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.server_bans where server_id = i.server_id and user_id = me) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if (select count(*) from public.server_members where user_id = me) >= 200 then
    raise exception 'server_limit_reached' using errcode = 'P0001';
  end if;

  insert into public.server_members (server_id, user_id) values (i.server_id, me);
  update public.invitations set uses = uses + 1 where id = i.id;
  return i.server_id;
end $$;
revoke execute on function public.join_server_with_invite(text) from public, anon;
grant execute on function public.join_server_with_invite(text) to authenticated;

create or replace function public.join_public_server(p_server uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not exists (select 1 from public.servers where id = p_server and is_public) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.server_bans where server_id = p_server and user_id = me) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if (select count(*) from public.server_members where user_id = me) >= 200 then
    raise exception 'server_limit_reached' using errcode = 'P0001';
  end if;
  insert into public.server_members (server_id, user_id) values (p_server, me) on conflict do nothing;
end $$;
revoke execute on function public.join_public_server(uuid) from public, anon;
grant execute on function public.join_public_server(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Denúncias
-- ---------------------------------------------------------------------
create type public.report_target as enum ('user', 'message', 'direct_message', 'server');
create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid references public.profiles (id) on delete set null,
  target_type      public.report_target not null,
  target_id        uuid not null,
  server_id        uuid references public.servers (id) on delete set null,
  reason           text not null check (reason in ('spam', 'harassment', 'hate', 'nsfw', 'violence', 'impersonation', 'other')),
  details          text check (char_length(details) <= 1000),
  status           public.report_status not null default 'open',
  resolution_note  text check (char_length(resolution_note) <= 1000),
  resolved_by      uuid references public.profiles (id) on delete set null,
  resolved_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_server_idx on public.reports (server_id, status);
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);

create or replace function public.reports_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.reporter_id := auth.uid();
  new.status := 'open';
  new.resolved_by := null;
  new.resolved_at := null;
  new.resolution_note := null;
  -- server_id derivado do alvo (não confia no cliente)
  new.server_id := case new.target_type
    when 'server' then new.target_id
    when 'message' then (select c.server_id from public.messages m join public.channels c on c.id = m.channel_id where m.id = new.target_id)
    else null end;
  if (select count(*) from public.reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  return new;
end $$;

create trigger reports_validate before insert on public.reports
  for each row execute function public.reports_before_insert();

create or replace function public.reports_before_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('resolved', 'dismissed') and old.status not in ('resolved', 'dismissed') then
    new.resolved_by := auth.uid();
    new.resolved_at := now();
    perform public.log_moderation(new.server_id, null, 'report_resolved', new.resolution_note, null, null,
      jsonb_build_object('report_id', new.id, 'status', new.status));
  end if;
  return new;
end $$;

create trigger reports_on_update before update on public.reports
  for each row execute function public.reports_before_update();

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.invitations enable row level security;
alter table public.notifications enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.reports enable row level security;

create policy "invitations: criador e gestores leem" on public.invitations for select to authenticated
  using (inviter_id = (select auth.uid()) or public.has_server_permission(server_id, 'manage_server'));
create policy "invitations: quem pode convidar cria" on public.invitations for insert to authenticated
  with check (inviter_id = (select auth.uid()) and public.has_server_permission(server_id, 'create_invites'));
create policy "invitations: criador ou gestor revoga" on public.invitations for update to authenticated
  using (inviter_id = (select auth.uid()) or public.has_server_permission(server_id, 'manage_server'));
create policy "invitations: criador ou gestor exclui" on public.invitations for delete to authenticated
  using (inviter_id = (select auth.uid()) or public.has_server_permission(server_id, 'manage_server'));
revoke update on public.invitations from authenticated, anon;
grant update (revoked_at) on public.invitations to authenticated;

create policy "notifications: dono lê" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications: dono marca como lida" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "notifications: dono exclui" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
revoke update on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

create policy "moderation_actions: auditoria do servidor ou admin" on public.moderation_actions for select to authenticated
  using (
    (server_id is not null and public.has_server_permission(server_id, 'view_audit_log'))
    or public.is_platform_admin()
  );

create policy "reports: denunciante, moderadores do servidor e admins leem" on public.reports for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or public.is_platform_admin()
    or (server_id is not null and public.has_server_permission(server_id, 'manage_messages'))
  );
create policy "reports: usuário denuncia" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));
create policy "reports: moderadores e admins resolvem" on public.reports for update to authenticated
  using (public.is_platform_admin() or (server_id is not null and public.has_server_permission(server_id, 'manage_messages')))
  with check (public.is_platform_admin() or (server_id is not null and public.has_server_permission(server_id, 'manage_messages')));
revoke update on public.reports from authenticated, anon;
grant update (status, resolution_note) on public.reports to authenticated;
