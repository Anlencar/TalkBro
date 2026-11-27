-- =====================================================================
-- TalkBro · 0008 · Realtime
--
-- Estratégia: o banco publica mudanças em tópicos PRIVADOS do Realtime
-- (realtime.broadcast_changes). Cada tópico tem autorização própria via
-- RLS em realtime.messages. Isso escala melhor que postgres_changes
-- (o Realtime não precisa checar RLS linha a linha para cada assinante)
-- e permite filtrar exclusões por canal.
--
--   channel:{channel_id}   mensagens, reações, anexos, digitação
--   dm:{conversation_id}   mensagens diretas, digitação
--   server:{server_id}     canais, membros, presença do servidor
--   user:{user_id}         notificações e atividade de DMs do próprio usuário
--   voice:{channel_id}     sinalização WebRTC + presença na sala de voz
-- =====================================================================

-- ---------------------------------------------------------------------
-- Autorização de tópicos
-- ---------------------------------------------------------------------
create or replace function public.can_access_realtime_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text := split_part(p_topic, ':', 1);
  v_id   uuid := public.try_uuid(split_part(p_topic, ':', 2));
begin
  if auth.uid() is null or v_id is null then return false; end if;
  return case v_kind
    when 'channel' then public.has_channel_permission(v_id, 'view_channel')
    when 'dm'      then public.is_dm_member(v_id)
    when 'server'  then public.is_server_member(v_id)
    when 'user'    then v_id = auth.uid()
    when 'voice'   then public.has_channel_permission(v_id, 'connect_voice')
    else false
  end;
end $$;

-- Mensagens enviadas pelo cliente (digitação, presença, sinalização)
create policy "realtime: ler tópicos autorizados" on realtime.messages for select to authenticated
  using (public.can_access_realtime_topic((select realtime.topic())));

create policy "realtime: enviar em tópicos autorizados" on realtime.messages for insert to authenticated
  with check (
    public.can_access_realtime_topic((select realtime.topic()))
    -- notificações do usuário só são produzidas pelo banco
    and split_part((select realtime.topic()), ':', 1) <> 'user'
  );

-- ---------------------------------------------------------------------
-- Triggers que publicam mudanças
-- ---------------------------------------------------------------------
create or replace function public.broadcast_channel_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_channel uuid := coalesce(new.channel_id, old.channel_id);
begin
  perform realtime.broadcast_changes(
    'channel:' || v_channel, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  return null;
end $$;

create trigger messages_broadcast after insert or update or delete on public.messages
  for each row execute function public.broadcast_channel_change();
create trigger message_reactions_broadcast after insert or delete on public.message_reactions
  for each row execute function public.broadcast_channel_change();
create trigger message_attachments_broadcast after insert or delete on public.message_attachments
  for each row execute function public.broadcast_channel_change();

create or replace function public.broadcast_dm_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_conv uuid := coalesce(new.conversation_id, old.conversation_id);
  v_member uuid;
begin
  perform realtime.broadcast_changes(
    'dm:' || v_conv, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);

  -- Atualiza a lista de conversas de cada participante
  if tg_table_name = 'direct_messages' and tg_op = 'INSERT' then
    for v_member in select user_id from public.direct_conversation_members where conversation_id = v_conv loop
      perform realtime.send(
        jsonb_build_object('conversation_id', v_conv, 'message_id', new.id, 'author_id', new.author_id, 'created_at', new.created_at),
        'dm_activity', 'user:' || v_member, true);
    end loop;
  end if;
  return null;
end $$;

create trigger direct_messages_broadcast after insert or update or delete on public.direct_messages
  for each row execute function public.broadcast_dm_change();
create trigger dm_attachments_broadcast after insert or delete on public.direct_message_attachments
  for each row execute function public.broadcast_dm_change();

create or replace function public.broadcast_server_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_server uuid := coalesce(new.server_id, old.server_id);
begin
  perform realtime.broadcast_changes(
    'server:' || v_server, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  return null;
end $$;

create trigger channels_broadcast after insert or update or delete on public.channels
  for each row execute function public.broadcast_server_change();
create trigger server_members_broadcast after insert or update or delete on public.server_members
  for each row execute function public.broadcast_server_change();
create trigger roles_broadcast after insert or update or delete on public.roles
  for each row execute function public.broadcast_server_change();

-- Avisa o próprio usuário quando entra/sai de servidores (atualiza a barra lateral)
create or replace function public.broadcast_membership_to_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('server_id', coalesce(new.server_id, old.server_id), 'op', tg_op),
    'membership', 'user:' || coalesce(new.user_id, old.user_id), true);
  return null;
end $$;

create trigger server_members_user_broadcast after insert or delete on public.server_members
  for each row execute function public.broadcast_membership_to_user();

create or replace function public.broadcast_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.broadcast_changes(
    'user:' || new.user_id, 'notification', tg_op, tg_table_name, tg_table_schema, new, null);
  return null;
end $$;

create trigger notifications_broadcast after insert on public.notifications
  for each row execute function public.broadcast_notification();

create or replace function public.broadcast_friend_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'friendship_requests' then
    perform realtime.send(jsonb_build_object('request_id', r.id, 'op', tg_op), 'friends', 'user:' || r.sender_id, true);
    perform realtime.send(jsonb_build_object('request_id', r.id, 'op', tg_op), 'friends', 'user:' || r.receiver_id, true);
  else
    perform realtime.send(jsonb_build_object('op', tg_op), 'friends', 'user:' || r.user_a, true);
    perform realtime.send(jsonb_build_object('op', tg_op), 'friends', 'user:' || r.user_b, true);
  end if;
  return null;
end $$;

create trigger friendship_requests_broadcast after insert or update on public.friendship_requests
  for each row execute function public.broadcast_friend_change();
create trigger friendships_broadcast after insert or delete on public.friendships
  for each row execute function public.broadcast_friend_change();
