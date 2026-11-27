-- =====================================================================
-- TalkBro · 0003 · Servidores, membros, cargos, permissões e canais
-- =====================================================================

-- Permissões disponíveis (o mesmo conjunto existe em lib/permissions.ts)
create type public.permission as enum (
  'administrator',
  'manage_server',
  'manage_channels',
  'manage_roles',
  'manage_messages',
  'kick_members',
  'ban_members',
  'mute_members',
  'create_invites',
  'view_audit_log',
  'view_channel',
  'send_messages',
  'attach_files',
  'add_reactions',
  'mention_everyone',
  'pin_messages',
  'connect_voice',
  'speak',
  'video'
);

create type public.channel_type as enum ('text', 'voice', 'video');

-- ---------------------------------------------------------------------
-- servers
-- ---------------------------------------------------------------------
create table public.servers (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete restrict,
  name          text not null check (char_length(trim(name)) between 2 and 100),
  description   text check (char_length(description) <= 500),
  icon_url      text check (char_length(icon_url) <= 1024),
  banner_url    text check (char_length(banner_url) <= 1024),
  is_public     boolean not null default false,
  -- Contador mantido por trigger: evita COUNT(*) na página de descoberta
  member_count  integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index servers_owner_idx on public.servers (owner_id);
create index servers_public_idx on public.servers (is_public, member_count desc) where is_public;
create index servers_name_search_idx on public.servers using gin (to_tsvector('simple', name || ' ' || coalesce(description, '')));

create trigger servers_updated_at before update on public.servers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- server_members
-- ---------------------------------------------------------------------
create table public.server_members (
  server_id    uuid not null references public.servers (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  nickname     text check (char_length(nickname) between 1 and 32),
  muted_until  timestamptz,
  joined_at    timestamptz not null default now(),
  primary key (server_id, user_id)
);
create index server_members_user_idx on public.server_members (user_id, joined_at);

-- ---------------------------------------------------------------------
-- server_bans
-- ---------------------------------------------------------------------
create table public.server_bans (
  server_id   uuid not null references public.servers (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  banned_by   uuid references public.profiles (id) on delete set null,
  reason      text check (char_length(reason) <= 512),
  created_at  timestamptz not null default now(),
  primary key (server_id, user_id)
);

-- ---------------------------------------------------------------------
-- roles / role_permissions / member_roles
-- ---------------------------------------------------------------------
create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  server_id   uuid not null references public.servers (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 48),
  color       text check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- Hierarquia: maior posição = mais poder. O cargo padrão (@todos) é 0.
  position    integer not null default 1 check (position >= 0),
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, server_id)
);
create unique index roles_one_default_per_server on public.roles (server_id) where is_default;
create index roles_server_idx on public.roles (server_id, position desc);

create trigger roles_updated_at before update on public.roles
  for each row execute function public.set_updated_at();

create table public.role_permissions (
  role_id     uuid not null references public.roles (id) on delete cascade,
  permission  public.permission not null,
  primary key (role_id, permission)
);

create table public.member_roles (
  server_id   uuid not null,
  user_id     uuid not null,
  role_id     uuid not null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id),
  foreign key (server_id, user_id) references public.server_members (server_id, user_id) on delete cascade,
  foreign key (role_id, server_id) references public.roles (id, server_id) on delete cascade
);
create index member_roles_server_user_idx on public.member_roles (server_id, user_id);
create index member_roles_role_idx on public.member_roles (role_id);

-- ---------------------------------------------------------------------
-- channels + overwrites por canal
-- ---------------------------------------------------------------------
create table public.channels (
  id               uuid primary key default gen_random_uuid(),
  server_id        uuid not null references public.servers (id) on delete cascade,
  name             text not null check (name ~ '^[^\s#@][^#@]{0,99}$'),
  type             public.channel_type not null default 'text',
  topic            text check (char_length(topic) <= 1024),
  category         text check (char_length(category) <= 48),
  position         integer not null default 0,
  is_private       boolean not null default false,
  slowmode_seconds integer not null default 0 check (slowmode_seconds between 0 and 21600),
  last_message_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index channels_server_idx on public.channels (server_id, position);

create trigger channels_updated_at before update on public.channels
  for each row execute function public.set_updated_at();

create table public.channel_permission_overwrites (
  channel_id  uuid not null references public.channels (id) on delete cascade,
  role_id     uuid not null references public.roles (id) on delete cascade,
  allow       public.permission[] not null default '{}',
  deny        public.permission[] not null default '{}',
  primary key (channel_id, role_id)
);

-- =====================================================================
-- Funções de autorização (base de todas as políticas RLS)
-- SECURITY DEFINER evita recursão de RLS; todas fixam search_path.
-- =====================================================================

create or replace function public.is_server_member(p_server uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.server_members where server_id = p_server and user_id = p_user);
$$;

create or replace function public.is_server_owner(p_server uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.servers where id = p_server and owner_id = p_user);
$$;

-- IDs dos cargos do membro (inclui sempre o cargo padrão)
create or replace function public.member_role_ids(p_server uuid, p_user uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from (
    select r.id from public.roles r where r.server_id = p_server and r.is_default
    union
    select mr.role_id from public.member_roles mr where mr.server_id = p_server and mr.user_id = p_user
  ) x;
$$;

-- Conjunto efetivo de permissões do membro no servidor
create or replace function public.member_permissions(p_server uuid, p_user uuid default auth.uid())
returns public.permission[] language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_muted timestamptz;
  v_perms public.permission[];
begin
  select owner_id into v_owner from public.servers where id = p_server;
  if v_owner is null then return '{}'; end if;
  if v_owner = p_user then return enum_range(null::public.permission); end if;

  select muted_until into v_muted from public.server_members where server_id = p_server and user_id = p_user;
  if not found then return '{}'; end if;

  select coalesce(array_agg(distinct rp.permission), '{}') into v_perms
    from public.role_permissions rp
   where rp.role_id = any (public.member_role_ids(p_server, p_user));

  if 'administrator' = any (v_perms) then
    return enum_range(null::public.permission);
  end if;

  -- Membro silenciado perde permissões de expressão
  if v_muted is not null and v_muted > now() then
    select coalesce(array_agg(p), '{}') into v_perms from unnest(v_perms) p
     where p not in ('send_messages', 'add_reactions', 'attach_files', 'speak', 'video', 'mention_everyone');
  end if;

  return v_perms;
end $$;

create or replace function public.has_server_permission(p_server uuid, p_perm public.permission, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_perm = any (public.member_permissions(p_server, p_user)), false);
$$;

-- Permissões efetivas em um canal, aplicando overwrites (deny e depois allow)
create or replace function public.channel_permissions(p_channel uuid, p_user uuid default auth.uid())
returns public.permission[] language plpgsql stable security definer set search_path = '' as $$
declare
  v_server   uuid;
  v_private  boolean;
  v_base     public.permission[];
  v_roles    uuid[];
  v_allow    public.permission[];
  v_deny     public.permission[];
  v_muted    timestamptz;
begin
  select server_id, is_private into v_server, v_private from public.channels where id = p_channel;
  if v_server is null then return '{}'; end if;

  v_base := public.member_permissions(v_server, p_user);
  if cardinality(v_base) = 0 then return '{}'; end if;
  if 'administrator' = any (v_base) then return v_base; end if;

  v_roles := public.member_role_ids(v_server, p_user);

  select coalesce(array_agg(distinct a), '{}') into v_allow
    from public.channel_permission_overwrites o, unnest(o.allow) a
   where o.channel_id = p_channel and o.role_id = any (v_roles);
  select coalesce(array_agg(distinct d), '{}') into v_deny
    from public.channel_permission_overwrites o, unnest(o.deny) d
   where o.channel_id = p_channel and o.role_id = any (v_roles);

  -- Canal privado: visível somente se um overwrite liberar
  if v_private then
    v_base := array_remove(v_base, 'view_channel');
  end if;

  select coalesce(array_agg(p), '{}') into v_base from unnest(v_base) p where p <> all (v_deny);
  select coalesce(array_agg(distinct p), '{}') into v_base from unnest(v_base || v_allow) p;

  -- O mute continua valendo mesmo que um overwrite libere
  select muted_until into v_muted from public.server_members where server_id = v_server and user_id = p_user;
  if v_muted is not null and v_muted > now() then
    select coalesce(array_agg(p), '{}') into v_base from unnest(v_base) p
     where p not in ('send_messages', 'add_reactions', 'attach_files', 'speak', 'video', 'mention_everyone');
  end if;

  if not ('view_channel' = any (v_base)) then return '{}'; end if;
  return v_base;
end $$;

create or replace function public.has_channel_permission(p_channel uuid, p_perm public.permission, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_perm = any (public.channel_permissions(p_channel, p_user)), false);
$$;

-- Posição mais alta do membro na hierarquia (dono = infinito)
create or replace function public.member_top_position(p_server uuid, p_user uuid default auth.uid())
returns integer language sql stable security definer set search_path = '' as $$
  select case
    when public.is_server_owner(p_server, p_user) then 2147483647
    else coalesce((
      select max(r.position) from public.roles r
       where r.id = any (public.member_role_ids(p_server, p_user))
    ), -1)
  end;
$$;

-- Pode o usuário atual gerenciar este cargo? (manage_roles + cargo abaixo do seu)
create or replace function public.can_manage_role(p_role uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.roles r
     where r.id = p_role
       and public.has_server_permission(r.server_id, 'manage_roles')
       and r.position < public.member_top_position(r.server_id)
  );
$$;

-- Ninguém concede uma permissão que não possui (impede autopromoção)
create or replace function public.can_grant_permission(p_server uuid, p_perm public.permission)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_server_permission(p_server, 'manage_roles')
     and public.has_server_permission(p_server, p_perm)
     and (p_perm <> 'administrator' or public.has_server_permission(p_server, 'administrator'));
$$;

-- Expostas ao cliente para a UI decidir o que mostrar
-- (a decisão real continua nas políticas)
grant execute on function public.member_permissions(uuid, uuid) to authenticated;
grant execute on function public.channel_permissions(uuid, uuid) to authenticated;

-- =====================================================================
-- Triggers de servidor
-- =====================================================================

-- Limite de criação de servidores por usuário
create or replace function public.servers_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.owner_id := coalesce(auth.uid(), new.owner_id);
  new.member_count := 0;
  if (select count(*) from public.servers where owner_id = new.owner_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  if (select count(*) from public.servers where owner_id = new.owner_id) >= 100 then
    raise exception 'server_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger servers_validate before insert on public.servers
  for each row execute function public.servers_before_insert();

-- Estrutura inicial: dono como membro, cargos padrão e canais padrão
create or replace function public.servers_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_everyone uuid;
  v_mod      uuid;
  v_admin    uuid;
begin
  insert into public.server_members (server_id, user_id) values (new.id, new.owner_id);

  insert into public.roles (server_id, name, position, is_default)
    values (new.id, 'Membro', 0, true) returning id into v_everyone;
  insert into public.roles (server_id, name, color, position)
    values (new.id, 'Moderador', '#22c55e', 1) returning id into v_mod;
  insert into public.roles (server_id, name, color, position)
    values (new.id, 'Administrador', '#8b5cf6', 2) returning id into v_admin;

  insert into public.role_permissions (role_id, permission)
  select v_everyone, p::public.permission from unnest(array[
    'view_channel', 'send_messages', 'attach_files', 'add_reactions',
    'create_invites', 'connect_voice', 'speak', 'video'
  ]) p;

  insert into public.role_permissions (role_id, permission)
  select v_mod, p::public.permission from unnest(array[
    'manage_messages', 'kick_members', 'mute_members', 'pin_messages',
    'view_audit_log', 'mention_everyone'
  ]) p;

  insert into public.role_permissions (role_id, permission) values (v_admin, 'administrator');

  insert into public.channels (server_id, name, type, position, category) values
    (new.id, 'geral', 'text', 0, 'Canais de texto'),
    (new.id, 'Sala de voz', 'voice', 1, 'Canais de voz');

  return new;
end $$;

create trigger servers_bootstrap after insert on public.servers
  for each row execute function public.servers_after_insert();

-- Contador de membros
create or replace function public.server_members_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.servers set member_count = member_count + 1 where id = new.server_id;
  elsif tg_op = 'DELETE' then
    update public.servers set member_count = greatest(member_count - 1, 0) where id = old.server_id;
  end if;
  return null;
end $$;

create trigger server_members_count_trg after insert or delete on public.server_members
  for each row execute function public.server_members_count();

-- Hierarquia também no UPDATE de posição de cargo
create or replace function public.roles_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Escritas sem usuário (service_role / SQL Editor) não passam pela hierarquia.
  -- No bootstrap do servidor, o criador já é dono e tem posição máxima.
  if auth.uid() is null then return new; end if;
  if new.position >= public.member_top_position(new.server_id) then
    raise exception 'role_hierarchy' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.is_default and new.position <> 0 then
    raise exception 'default_role_position' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger roles_hierarchy before insert or update on public.roles
  for each row execute function public.roles_before_write();

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.servers enable row level security;
alter table public.server_members enable row level security;
alter table public.server_bans enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.member_roles enable row level security;
alter table public.channels enable row level security;
alter table public.channel_permission_overwrites enable row level security;

-- servers
create policy "servers: membros, públicos e admins leem" on public.servers for select to authenticated
  using (is_public or public.is_server_member(id) or public.is_platform_admin());
create policy "servers: usuário cria como dono" on public.servers for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "servers: manage_server edita" on public.servers for update to authenticated
  using (public.has_server_permission(id, 'manage_server'))
  with check (public.has_server_permission(id, 'manage_server'));
create policy "servers: dono exclui" on public.servers for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke update on public.servers from authenticated, anon;
grant update (name, description, icon_url, banner_url, is_public) on public.servers to authenticated;

-- server_members (entrada apenas por RPC de convite/servidor público)
create policy "server_members: membros do servidor leem" on public.server_members for select to authenticated
  using (public.is_server_member(server_id) or public.is_platform_admin());
create policy "server_members: membro edita o próprio apelido" on public.server_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "server_members: membro sai (exceto o dono)" on public.server_members for delete to authenticated
  using (user_id = (select auth.uid()) and not public.is_server_owner(server_id));

revoke update on public.server_members from authenticated, anon;
grant update (nickname) on public.server_members to authenticated;

-- server_bans (escrita apenas via RPC de moderação)
create policy "server_bans: quem pode banir lê" on public.server_bans for select to authenticated
  using (public.has_server_permission(server_id, 'ban_members'));

-- roles
create policy "roles: membros leem" on public.roles for select to authenticated
  using (public.is_server_member(server_id));
create policy "roles: manage_roles cria" on public.roles for insert to authenticated
  with check (public.has_server_permission(server_id, 'manage_roles') and not is_default);
create policy "roles: manage_roles edita abaixo do seu cargo" on public.roles for update to authenticated
  using (public.can_manage_role(id)) with check (public.has_server_permission(server_id, 'manage_roles'));
create policy "roles: manage_roles exclui abaixo do seu cargo" on public.roles for delete to authenticated
  using (public.can_manage_role(id) and not is_default);

revoke update on public.roles from authenticated, anon;
grant update (name, color, position) on public.roles to authenticated;

-- role_permissions
create policy "role_permissions: membros leem" on public.role_permissions for select to authenticated
  using (exists (select 1 from public.roles r where r.id = role_id and public.is_server_member(r.server_id)));
create policy "role_permissions: concede somente o que possui" on public.role_permissions for insert to authenticated
  with check (
    public.can_manage_role(role_id)
    and exists (select 1 from public.roles r where r.id = role_id and public.can_grant_permission(r.server_id, permission))
  );
create policy "role_permissions: remove de cargo inferior" on public.role_permissions for delete to authenticated
  using (
    public.can_manage_role(role_id)
    and exists (select 1 from public.roles r where r.id = role_id and public.can_grant_permission(r.server_id, permission))
  );

-- member_roles
create policy "member_roles: membros leem" on public.member_roles for select to authenticated
  using (public.is_server_member(server_id));
create policy "member_roles: atribui cargo inferior" on public.member_roles for insert to authenticated
  with check (
    public.can_manage_role(role_id)
    and not exists (select 1 from public.roles r where r.id = role_id and r.is_default)
    -- não pode atribuir cargo com permissões que o próprio usuário não tem
    and not exists (
      select 1 from public.role_permissions rp
       where rp.role_id = member_roles.role_id
         and not public.has_server_permission(member_roles.server_id, rp.permission)
    )
  );
create policy "member_roles: remove cargo inferior" on public.member_roles for delete to authenticated
  using (public.can_manage_role(role_id));

-- channels
create policy "channels: quem pode ver lê" on public.channels for select to authenticated
  using (public.has_channel_permission(id, 'view_channel'));
create policy "channels: manage_channels cria" on public.channels for insert to authenticated
  with check (public.has_server_permission(server_id, 'manage_channels'));
create policy "channels: manage_channels edita" on public.channels for update to authenticated
  using (public.has_server_permission(server_id, 'manage_channels'))
  with check (public.has_server_permission(server_id, 'manage_channels'));
create policy "channels: manage_channels exclui" on public.channels for delete to authenticated
  using (public.has_server_permission(server_id, 'manage_channels'));

revoke update on public.channels from authenticated, anon;
grant update (name, topic, category, position, is_private, slowmode_seconds) on public.channels to authenticated;

-- overwrites
create policy "overwrites: membros leem" on public.channel_permission_overwrites for select to authenticated
  using (exists (select 1 from public.channels c where c.id = channel_id and public.is_server_member(c.server_id)));
create policy "overwrites: manage_channels + manage_roles escrevem" on public.channel_permission_overwrites for all to authenticated
  using (exists (
    select 1 from public.channels c where c.id = channel_id
       and public.has_server_permission(c.server_id, 'manage_channels')
       and public.has_server_permission(c.server_id, 'manage_roles')))
  with check (exists (
    select 1 from public.channels c where c.id = channel_id
       and public.has_server_permission(c.server_id, 'manage_channels')
       and public.has_server_permission(c.server_id, 'manage_roles')));
