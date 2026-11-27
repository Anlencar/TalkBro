-- =====================================================================
-- TalkBro · 0004 · Mensagens de canal, reações, anexos, fixadas e leitura
-- =====================================================================

create table public.messages (
  id                uuid primary key default gen_random_uuid(),
  channel_id        uuid not null references public.channels (id) on delete cascade,
  author_id         uuid references public.profiles (id) on delete set null,
  content           text not null default '' check (char_length(content) <= 4000),
  reply_to_id       uuid references public.messages (id) on delete set null,
  -- Gerado no cliente: garante idempotência (reenvio não duplica)
  client_nonce      uuid,
  mentions          uuid[] not null default '{}',
  mention_everyone  boolean not null default false,
  pinned_at         timestamptz,
  pinned_by         uuid references public.profiles (id) on delete set null,
  edited_at         timestamptz,
  created_at        timestamptz not null default now(),
  unique (author_id, client_nonce)
);
-- Paginação por cursor (created_at, id) dentro do canal
create index messages_channel_created_idx on public.messages (channel_id, created_at desc, id desc);
create index messages_author_created_idx on public.messages (author_id, created_at desc);
create index messages_pinned_idx on public.messages (channel_id, pinned_at desc) where pinned_at is not null;
create index messages_mentions_idx on public.messages using gin (mentions);
create index messages_reply_idx on public.messages (reply_to_id) where reply_to_id is not null;

-- Extrai menções no formato <@uuid> e mantém apenas membros do servidor
create or replace function public.extract_mentions(p_content text, p_server uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce((array_agg(distinct m.uid))[1:50], '{}')
    from (
      select (regexp_matches(
        p_content,
        '<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>', 'g'))[1]::uuid as uid
    ) m
   where exists (select 1 from public.server_members sm where sm.server_id = p_server and sm.user_id = m.uid);
$$;

create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_server   uuid;
  v_slowmode integer;
  v_last     timestamptz;
begin
  new.author_id := auth.uid();
  new.created_at := now();
  new.edited_at := null;
  new.pinned_at := null;
  new.pinned_by := null;

  select server_id, slowmode_seconds into v_server, v_slowmode from public.channels where id = new.channel_id;

  -- Resposta precisa ser do mesmo canal
  if new.reply_to_id is not null and not exists (
    select 1 from public.messages where id = new.reply_to_id and channel_id = new.channel_id
  ) then
    new.reply_to_id := null;
  end if;

  -- Rate limit: 5 mensagens a cada 5 segundos por usuário (todas as salas)
  if (select count(*) from public.messages
       where author_id = new.author_id and created_at > now() - interval '5 seconds') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;

  -- Slowmode (quem gerencia mensagens não é afetado)
  if v_slowmode > 0 and not public.has_channel_permission(new.channel_id, 'manage_messages') then
    select max(created_at) into v_last from public.messages
     where channel_id = new.channel_id and author_id = new.author_id;
    if v_last is not null and v_last > now() - make_interval(secs => v_slowmode) then
      raise exception 'slowmode' using errcode = 'P0429';
    end if;
  end if;

  new.mentions := public.extract_mentions(new.content, v_server);
  new.mention_everyone := (new.content ~ '(^|\s)@(everyone|todos)(\s|$)')
    and public.has_channel_permission(new.channel_id, 'mention_everyone');
  return new;
end $$;

create trigger messages_validate before insert on public.messages
  for each row execute function public.messages_before_insert();

create or replace function public.messages_before_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.content is distinct from old.content then
    new.edited_at := now();
    new.mentions := public.extract_mentions(
      new.content, (select server_id from public.channels where id = new.channel_id));
  end if;
  return new;
end $$;

create trigger messages_on_edit before update on public.messages
  for each row execute function public.messages_before_update();

create or replace function public.messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.channels set last_message_at = new.created_at where id = new.channel_id;
  return null;
end $$;

create trigger messages_touch_channel after insert on public.messages
  for each row execute function public.messages_after_insert();

-- Fixar / desafixar
create or replace function public.set_message_pinned(p_message uuid, p_pinned boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_channel uuid;
begin
  select channel_id into v_channel from public.messages where id = p_message;
  if v_channel is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not (public.has_channel_permission(v_channel, 'pin_messages')
          or public.has_channel_permission(v_channel, 'manage_messages')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_pinned and (select count(*) from public.messages where channel_id = v_channel and pinned_at is not null) >= 50 then
    raise exception 'pin_limit' using errcode = 'P0001';
  end if;
  update public.messages
     set pinned_at = case when p_pinned then now() end,
         pinned_by = case when p_pinned then auth.uid() end
   where id = p_message;
end $$;
revoke execute on function public.set_message_pinned(uuid, boolean) from public, anon;
grant execute on function public.set_message_pinned(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Reações
-- ---------------------------------------------------------------------
create table public.message_reactions (
  message_id  uuid not null references public.messages (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  -- channel_id é derivado da mensagem (trigger) para RLS e filtro Realtime eficientes
  channel_id  uuid not null references public.channels (id) on delete cascade,
  emoji       text not null check (char_length(emoji) between 1 and 32 and emoji !~ '[<>"''\s]'),
  created_at  timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index message_reactions_channel_idx on public.message_reactions (channel_id);

create or replace function public.message_reactions_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  select channel_id into new.channel_id from public.messages where id = new.message_id;
  if new.channel_id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if (select count(distinct emoji) from public.message_reactions where message_id = new.message_id) >= 20
     and not exists (select 1 from public.message_reactions where message_id = new.message_id and emoji = new.emoji) then
    raise exception 'reaction_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger message_reactions_validate before insert on public.message_reactions
  for each row execute function public.message_reactions_before_insert();

-- ---------------------------------------------------------------------
-- Anexos (arquivo no bucket privado "attachments")
-- Caminho obrigatório: {channel_id}/{user_id}/{uuid}-{nome}
-- ---------------------------------------------------------------------
create table public.message_attachments (
  id            uuid primary key default gen_random_uuid(),
  message_id    uuid not null references public.messages (id) on delete cascade,
  channel_id    uuid not null references public.channels (id) on delete cascade,
  uploader_id   uuid not null references public.profiles (id) on delete cascade,
  storage_path  text not null unique check (char_length(storage_path) <= 512),
  file_name     text not null check (char_length(file_name) between 1 and 255),
  content_type  text not null check (content_type in (
                  'image/png', 'image/jpeg', 'image/gif', 'image/webp',
                  'video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/webm',
                  'application/pdf', 'text/plain', 'application/zip')),
  size_bytes    integer not null check (size_bytes between 1 and 26214400), -- 25 MB
  width         integer,
  height        integer,
  created_at    timestamptz not null default now()
);
create index message_attachments_message_idx on public.message_attachments (message_id);

create or replace function public.message_attachments_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.uploader_id := auth.uid();
  select channel_id into new.channel_id from public.messages
   where id = new.message_id and author_id = new.uploader_id;
  if new.channel_id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if new.storage_path not like new.channel_id::text || '/' || new.uploader_id::text || '/%' then
    raise exception 'invalid_storage_path' using errcode = '22023';
  end if;
  if (select count(*) from public.message_attachments where message_id = new.message_id) >= 10 then
    raise exception 'attachment_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger message_attachments_validate before insert on public.message_attachments
  for each row execute function public.message_attachments_before_insert();

-- ---------------------------------------------------------------------
-- Indicadores de leitura por canal
-- ---------------------------------------------------------------------
create table public.channel_read_states (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  channel_id    uuid not null references public.channels (id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  primary key (user_id, channel_id)
);

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_attachments enable row level security;
alter table public.channel_read_states enable row level security;

create policy "messages: quem vê o canal lê" on public.messages for select to authenticated
  using (public.has_channel_permission(channel_id, 'view_channel'));
create policy "messages: quem pode enviar cria" on public.messages for insert to authenticated
  with check (author_id = (select auth.uid()) and public.has_channel_permission(channel_id, 'send_messages'));
create policy "messages: autor edita" on public.messages for update to authenticated
  using (author_id = (select auth.uid()) and public.has_channel_permission(channel_id, 'view_channel'))
  with check (author_id = (select auth.uid()));
create policy "messages: autor ou moderador exclui" on public.messages for delete to authenticated
  using (author_id = (select auth.uid()) or public.has_channel_permission(channel_id, 'manage_messages'));

revoke update on public.messages from authenticated, anon;
grant update (content) on public.messages to authenticated;

create policy "reactions: quem vê o canal lê" on public.message_reactions for select to authenticated
  using (public.has_channel_permission(channel_id, 'view_channel'));
create policy "reactions: quem pode reagir cria" on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_channel_permission(channel_id, 'add_reactions'));
create policy "reactions: remove a própria" on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "attachments: quem vê o canal lê" on public.message_attachments for select to authenticated
  using (public.has_channel_permission(channel_id, 'view_channel'));
create policy "attachments: autor com attach_files cria" on public.message_attachments for insert to authenticated
  with check (uploader_id = (select auth.uid()) and public.has_channel_permission(channel_id, 'attach_files'));

create policy "read_states: dono lê" on public.channel_read_states for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read_states: dono cria" on public.channel_read_states for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_channel_permission(channel_id, 'view_channel'));
create policy "read_states: dono atualiza" on public.channel_read_states for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
