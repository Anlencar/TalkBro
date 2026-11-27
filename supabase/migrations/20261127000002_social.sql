-- =====================================================================
-- TalkBro · 0002 · Amizades, solicitações e bloqueios
-- =====================================================================

create type public.friend_request_status as enum ('pending', 'accepted', 'declined', 'cancelled');

-- ---------------------------------------------------------------------
-- user_blocks
-- ---------------------------------------------------------------------
create table public.user_blocks (
  blocker_id  uuid not null references public.profiles (id) on delete cascade,
  blocked_id  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

-- Verdadeiro se qualquer um dos dois bloqueou o outro
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- ---------------------------------------------------------------------
-- friendships — par ordenado (user_a < user_b) evita duplicidade
-- ---------------------------------------------------------------------
create table public.friendships (
  user_a      uuid not null references public.profiles (id) on delete cascade,
  user_b      uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_user_b_idx on public.friendships (user_b);

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships
    where user_a = least(a, b) and user_b = greatest(a, b)
  );
$$;

-- ---------------------------------------------------------------------
-- friendship_requests
-- ---------------------------------------------------------------------
create table public.friendship_requests (
  id           uuid primary key default gen_random_uuid(),
  sender_id    uuid not null references public.profiles (id) on delete cascade,
  receiver_id  uuid not null references public.profiles (id) on delete cascade,
  status       public.friend_request_status not null default 'pending',
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  check (sender_id <> receiver_id)
);
-- Só pode existir uma solicitação pendente por par (em qualquer direção)
create unique index friendship_requests_pending_pair_idx
  on public.friendship_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id))
  where status = 'pending';
create index friendship_requests_receiver_idx on public.friendship_requests (receiver_id, status);
create index friendship_requests_sender_idx on public.friendship_requests (sender_id, status, created_at);

-- Validação no banco: bloqueio, amizade existente e rate limit
create or replace function public.friendship_requests_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.is_blocked_between(new.sender_id, new.receiver_id) then
    raise exception 'blocked' using errcode = '42501';
  end if;
  if public.are_friends(new.sender_id, new.receiver_id) then
    raise exception 'already_friends' using errcode = '23505';
  end if;
  if (select count(*) from public.friendship_requests
      where sender_id = new.sender_id and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  new.status := 'pending';
  new.created_at := now();
  new.responded_at := null;
  return new;
end $$;

create trigger friendship_requests_validate
  before insert on public.friendship_requests
  for each row execute function public.friendship_requests_before_insert();

-- Aceitar / recusar / cancelar — via RPC para criar a amizade de forma atômica
create or replace function public.respond_friend_request(p_request uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.friendship_requests;
  me uuid := auth.uid();
begin
  select * into r from public.friendship_requests where id = p_request for update;
  if not found or r.status <> 'pending' then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;

  if r.receiver_id = me then
    if p_accept then
      if public.is_blocked_between(r.sender_id, r.receiver_id) then
        raise exception 'blocked' using errcode = '42501';
      end if;
      update public.friendship_requests set status = 'accepted', responded_at = now() where id = r.id;
      insert into public.friendships (user_a, user_b)
      values (least(r.sender_id, r.receiver_id), greatest(r.sender_id, r.receiver_id))
      on conflict do nothing;
    else
      update public.friendship_requests set status = 'declined', responded_at = now() where id = r.id;
    end if;
  elsif r.sender_id = me and not p_accept then
    update public.friendship_requests set status = 'cancelled', responded_at = now() where id = r.id;
  else
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
revoke execute on function public.respond_friend_request(uuid, boolean) from public, anon;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;

-- Ao bloquear: desfaz amizade e encerra solicitações pendentes
create or replace function public.user_blocks_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships
   where user_a = least(new.blocker_id, new.blocked_id)
     and user_b = greatest(new.blocker_id, new.blocked_id);
  update public.friendship_requests
     set status = 'cancelled', responded_at = now()
   where status = 'pending'
     and least(sender_id, receiver_id) = least(new.blocker_id, new.blocked_id)
     and greatest(sender_id, receiver_id) = greatest(new.blocker_id, new.blocked_id);
  return new;
end $$;

create trigger user_blocks_cleanup
  after insert on public.user_blocks
  for each row execute function public.user_blocks_after_insert();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.user_blocks enable row level security;
alter table public.friendships enable row level security;
alter table public.friendship_requests enable row level security;

-- Bloqueios: cada um vê e gerencia apenas os próprios
create policy "user_blocks: dono lê" on public.user_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy "user_blocks: dono cria" on public.user_blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
create policy "user_blocks: dono remove" on public.user_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- Amizades: participantes leem e podem desfazer. Criação apenas via RPC.
create policy "friendships: participantes leem" on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy "friendships: participantes removem" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (user_a, user_b));

-- Solicitações: envolvidos leem; remetente cria. Atualização apenas via RPC.
create policy "friendship_requests: envolvidos leem" on public.friendship_requests for select to authenticated
  using ((select auth.uid()) in (sender_id, receiver_id));
create policy "friendship_requests: remetente cria" on public.friendship_requests for insert to authenticated
  with check (sender_id = (select auth.uid()));
