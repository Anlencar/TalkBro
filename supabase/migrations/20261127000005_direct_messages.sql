-- =====================================================================
-- TalkBro · 0005 · Conversas privadas (DMs)
-- =====================================================================

create table public.direct_conversations (
  id               uuid primary key default gen_random_uuid(),
  -- "menor_uuid:maior_uuid" — garante uma única conversa por par
  dm_key           text not null unique,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz
);

create table public.direct_conversation_members (
  conversation_id  uuid not null references public.direct_conversations (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  -- 'epoch': tudo o que chegar depois de entrar na conversa conta como não lido
  last_read_at     timestamptz not null default 'epoch',
  archived_at      timestamptz,
  closed_at        timestamptz,
  joined_at        timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index dcm_user_idx on public.direct_conversation_members (user_id);

create table public.direct_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.direct_conversations (id) on delete cascade,
  author_id        uuid references public.profiles (id) on delete set null,
  content          text not null default '' check (char_length(content) <= 4000),
  reply_to_id      uuid references public.direct_messages (id) on delete set null,
  client_nonce     uuid,
  edited_at        timestamptz,
  created_at       timestamptz not null default now(),
  unique (author_id, client_nonce)
);
create index direct_messages_conv_created_idx on public.direct_messages (conversation_id, created_at desc, id desc);
create index direct_messages_author_created_idx on public.direct_messages (author_id, created_at desc);

-- Caminho no bucket "attachments": dm/{conversation_id}/{user_id}/{uuid}-{nome}
create table public.direct_message_attachments (
  id                uuid primary key default gen_random_uuid(),
  message_id        uuid not null references public.direct_messages (id) on delete cascade,
  conversation_id   uuid not null references public.direct_conversations (id) on delete cascade,
  uploader_id       uuid not null references public.profiles (id) on delete cascade,
  storage_path      text not null unique check (char_length(storage_path) <= 512),
  file_name         text not null check (char_length(file_name) between 1 and 255),
  content_type      text not null check (content_type in (
                      'image/png', 'image/jpeg', 'image/gif', 'image/webp',
                      'video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/webm',
                      'application/pdf', 'text/plain', 'application/zip')),
  size_bytes        integer not null check (size_bytes between 1 and 26214400),
  width             integer,
  height            integer,
  created_at        timestamptz not null default now()
);
create index dm_attachments_message_idx on public.direct_message_attachments (message_id);

-- ---------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------
create or replace function public.is_dm_member(p_conversation uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.direct_conversation_members
     where conversation_id = p_conversation and user_id = p_user
  );
$$;

create or replace function public.dm_other_member(p_conversation uuid, p_user uuid default auth.uid())
returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from public.direct_conversation_members
   where conversation_id = p_conversation and user_id <> p_user
   limit 1;
$$;

-- Abre (ou reabre) a conversa com outro usuário respeitando bloqueios e preferências
create or replace function public.get_or_create_dm(p_other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me        uuid := auth.uid();
  v_key     text;
  v_id      uuid;
  v_policy  text;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_other = me then raise exception 'invalid_target' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles where id = p_other) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if public.is_blocked_between(me, p_other) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  v_key := least(me, p_other)::text || ':' || greatest(me, p_other)::text;
  select id into v_id from public.direct_conversations where dm_key = v_key;

  if v_id is null then
    select allow_dms_from into v_policy from public.user_settings where user_id = p_other;
    if v_policy = 'nobody' or (v_policy = 'friends' and not public.are_friends(me, p_other)) then
      raise exception 'dms_disabled' using errcode = '42501';
    end if;

    insert into public.direct_conversations (dm_key) values (v_key)
      on conflict (dm_key) do update set dm_key = excluded.dm_key
      returning id into v_id;
    insert into public.direct_conversation_members (conversation_id, user_id)
      values (v_id, me), (v_id, p_other)
      on conflict do nothing;
  end if;

  update public.direct_conversation_members
     set closed_at = null, archived_at = null
   where conversation_id = v_id and user_id = me;
  return v_id;
end $$;
revoke execute on function public.get_or_create_dm(uuid) from public, anon;
grant execute on function public.get_or_create_dm(uuid) to authenticated;

-- Lista de conversas com contagem de não lidas (limitada a 99 por conversa)
create or replace function public.dm_conversations_overview(p_include_archived boolean default false)
returns table (
  conversation_id  uuid,
  other_user_id    uuid,
  last_message_at  timestamptz,
  last_read_at     timestamptz,
  archived_at      timestamptz,
  unread_count     integer
) language sql stable security definer set search_path = '' as $$
  select m.conversation_id,
         public.dm_other_member(m.conversation_id, m.user_id),
         c.last_message_at,
         m.last_read_at,
         m.archived_at,
         (select count(*)::int from (
            select 1 from public.direct_messages dm
             where dm.conversation_id = m.conversation_id
               and dm.created_at > m.last_read_at
               and dm.author_id is distinct from m.user_id
             limit 99) u)
    from public.direct_conversation_members m
    join public.direct_conversations c on c.id = m.conversation_id
   where m.user_id = auth.uid()
     and m.closed_at is null
     and (p_include_archived or m.archived_at is null)
   order by c.last_message_at desc nulls last
   limit 200;
$$;
revoke execute on function public.dm_conversations_overview(boolean) from public, anon;
grant execute on function public.dm_conversations_overview(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Triggers de mensagens diretas
-- ---------------------------------------------------------------------
create or replace function public.direct_messages_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_other uuid;
begin
  new.author_id := auth.uid();
  new.created_at := now();
  new.edited_at := null;

  v_other := public.dm_other_member(new.conversation_id, new.author_id);
  if v_other is not null and public.is_blocked_between(new.author_id, v_other) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if new.reply_to_id is not null and not exists (
    select 1 from public.direct_messages where id = new.reply_to_id and conversation_id = new.conversation_id
  ) then
    new.reply_to_id := null;
  end if;

  if (select count(*) from public.direct_messages
       where author_id = new.author_id and created_at > now() - interval '5 seconds') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  return new;
end $$;

create trigger direct_messages_validate before insert on public.direct_messages
  for each row execute function public.direct_messages_before_insert();

create or replace function public.direct_messages_before_update()
returns trigger language plpgsql as $$
begin
  if new.content is distinct from old.content then new.edited_at := now(); end if;
  return new;
end $$;

create trigger direct_messages_on_edit before update on public.direct_messages
  for each row execute function public.direct_messages_before_update();

create or replace function public.direct_messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.direct_conversations set last_message_at = new.created_at where id = new.conversation_id;
  -- Nova mensagem reabre a conversa para quem tinha fechado/arquivado
  update public.direct_conversation_members
     set closed_at = null, archived_at = null
   where conversation_id = new.conversation_id and (closed_at is not null or archived_at is not null);
  -- Quem envia leu até aqui
  update public.direct_conversation_members
     set last_read_at = new.created_at
   where conversation_id = new.conversation_id and user_id = new.author_id;
  return null;
end $$;

create trigger direct_messages_touch after insert on public.direct_messages
  for each row execute function public.direct_messages_after_insert();

create or replace function public.dm_attachments_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.uploader_id := auth.uid();
  select conversation_id into new.conversation_id from public.direct_messages
   where id = new.message_id and author_id = new.uploader_id;
  if new.conversation_id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if new.storage_path not like 'dm/' || new.conversation_id::text || '/' || new.uploader_id::text || '/%' then
    raise exception 'invalid_storage_path' using errcode = '22023';
  end if;
  if (select count(*) from public.direct_message_attachments where message_id = new.message_id) >= 10 then
    raise exception 'attachment_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger dm_attachments_validate before insert on public.direct_message_attachments
  for each row execute function public.dm_attachments_before_insert();

-- =====================================================================
-- RLS — somente participantes acessam
-- =====================================================================
alter table public.direct_conversations enable row level security;
alter table public.direct_conversation_members enable row level security;
alter table public.direct_messages enable row level security;
alter table public.direct_message_attachments enable row level security;

create policy "dm_conversations: participantes leem" on public.direct_conversations for select to authenticated
  using (public.is_dm_member(id));

create policy "dm_members: participantes leem" on public.direct_conversation_members for select to authenticated
  using (public.is_dm_member(conversation_id));
create policy "dm_members: atualiza o próprio estado" on public.direct_conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke update on public.direct_conversation_members from authenticated, anon;
grant update (last_read_at, archived_at, closed_at) on public.direct_conversation_members to authenticated;

create policy "direct_messages: participantes leem" on public.direct_messages for select to authenticated
  using (public.is_dm_member(conversation_id));
create policy "direct_messages: participante envia" on public.direct_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and public.is_dm_member(conversation_id));
create policy "direct_messages: autor edita" on public.direct_messages for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "direct_messages: autor exclui" on public.direct_messages for delete to authenticated
  using (author_id = (select auth.uid()));

revoke update on public.direct_messages from authenticated, anon;
grant update (content) on public.direct_messages to authenticated;

create policy "dm_attachments: participantes leem" on public.direct_message_attachments for select to authenticated
  using (public.is_dm_member(conversation_id));
create policy "dm_attachments: autor cria" on public.direct_message_attachments for insert to authenticated
  with check (uploader_id = (select auth.uid()) and public.is_dm_member(conversation_id));
