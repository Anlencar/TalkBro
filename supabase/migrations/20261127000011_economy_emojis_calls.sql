-- =====================================================================
-- TalkBro · 0011 · Link personalizado (correção), emojis de servidor,
-- BroCoins (carteira, loja, Imperador, impulsos) e chamadas em DM
--
-- Regras de segurança da economia:
--   * O saldo NUNCA é escrito pelo cliente: só por funções SECURITY DEFINER.
--   * Crédito de compra com dinheiro real só via service_role (webhook do
--     Mercado Pago, que confirma o pagamento direto na API deles).
--   * Toda movimentação fica registrada em coin_transactions (extrato).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Link personalizado: "talkbro" deixa de ser reservado e a checagem
--    de disponibilidade passa a usar exatamente as mesmas regras do banco
-- ---------------------------------------------------------------------
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.servers'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%vanity_code%'
  loop
    execute format('alter table public.servers drop constraint %I', c);
  end loop;
end $$;

create or replace function public.is_reserved_vanity(p_code text)
returns boolean language sql immutable as $$
  select lower(p_code) in ('admin', 'api', 'login', 'register', 'suporte', 'support', 'discover',
                           'settings', 'home', 'invite', 'servers', 'dm', 'auth', 'friends', 'wallet', 'shop');
$$;

alter table public.servers add constraint servers_vanity_code_check
  check (vanity_code is null or (vanity_code::text ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'
                                 and not public.is_reserved_vanity(vanity_code::text)));

create or replace function public.is_vanity_available(p_code text, p_server uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select lower(p_code) ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'
     and not public.is_reserved_vanity(p_code)
     and not exists (select 1 from public.servers where lower(vanity_code::text) = lower(p_code) and id is distinct from p_server)
     and not exists (select 1 from public.invitations where code = p_code);
$$;
grant execute on function public.is_vanity_available(text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2) Impulsos de servidor (precisa vir antes dos emojis: o limite de
--    emojis depende do nível)
-- ---------------------------------------------------------------------
create table public.server_boosts (
  id          uuid primary key default gen_random_uuid(),
  server_id   uuid not null references public.servers (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  source      text not null check (source in ('premium', 'coins')),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index server_boosts_server_idx on public.server_boosts (server_id, expires_at);
create index server_boosts_user_idx on public.server_boosts (user_id, expires_at);

create or replace function public.server_boost_count(p_server uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.server_boosts where server_id = p_server and expires_at > now();
$$;

-- Nível 1: 2 impulsos · Nível 2: 7 · Nível 3: 14
create or replace function public.server_boost_level(p_server uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case
    when n >= 14 then 3
    when n >= 7 then 2
    when n >= 2 then 1
    else 0 end
  from (select public.server_boost_count(p_server) as n) t;
$$;

create or replace function public.server_emoji_limit(p_server uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select (array[30, 60, 120, 250])[public.server_boost_level(p_server) + 1];
$$;

alter table public.server_boosts enable row level security;
create policy "server_boosts: membros e dono leem" on public.server_boosts for select to authenticated
  using (user_id = (select auth.uid()) or public.is_server_member(server_id));
-- Escrita apenas pelas funções boost_server / remove_boost

-- ---------------------------------------------------------------------
-- 3) Emojis personalizados de servidor  — usados como <:nome:id>
-- ---------------------------------------------------------------------
create table public.server_emojis (
  id          uuid primary key default gen_random_uuid(),
  server_id   uuid not null references public.servers (id) on delete cascade,
  name        text not null check (name ~ '^[a-zA-Z0-9_]{2,32}$'),
  animated    boolean not null default false,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index server_emojis_name_idx on public.server_emojis (server_id, lower(name));

create or replace function public.server_emojis_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  if (select count(*) from public.server_emojis where server_id = new.server_id)
     >= public.server_emoji_limit(new.server_id) then
    raise exception 'emoji_limit' using errcode = 'P0001',
      hint = 'O servidor atingiu o limite de emojis do nível atual. Impulsione para liberar mais.';
  end if;
  return new;
end $$;
create trigger server_emojis_validate before insert on public.server_emojis
  for each row execute function public.server_emojis_before_insert();

alter table public.server_emojis enable row level security;
create policy "server_emojis: membros leem" on public.server_emojis for select to authenticated
  using (public.is_server_member(server_id));
create policy "server_emojis: gerente cria" on public.server_emojis for insert to authenticated
  with check (public.has_server_permission(server_id, 'manage_server'));
create policy "server_emojis: gerente remove" on public.server_emojis for delete to authenticated
  using (public.has_server_permission(server_id, 'manage_server'));
revoke update on public.server_emojis from authenticated, anon;
grant update (name) on public.server_emojis to authenticated;
create policy "server_emojis: gerente renomeia" on public.server_emojis for update to authenticated
  using (public.has_server_permission(server_id, 'manage_server'))
  with check (public.has_server_permission(server_id, 'manage_server'));

-- Arquivo do emoji: bucket público "emojis", caminho = {emoji_id}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('emojis', 'emojis', true, 524288, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_manage_emoji_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.server_emojis e
     where e.id = public.try_uuid(p_name)
       and public.has_server_permission(e.server_id, 'manage_server')
  );
$$;
grant execute on function public.can_manage_emoji_file(text) to authenticated;

create policy "emojis: leitura pública" on storage.objects for select
  using (bucket_id = 'emojis');
create policy "emojis: gerente envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'emojis' and public.can_manage_emoji_file(name));
create policy "emojis: gerente remove" on storage.objects for delete to authenticated
  using (bucket_id = 'emojis' and public.can_manage_emoji_file(name));

-- ---------------------------------------------------------------------
-- 4) BroCoins — carteira e extrato
-- ---------------------------------------------------------------------
create table public.wallets (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  balance     bigint not null default 0 check (balance >= 0),
  updated_at  timestamptz not null default now()
);

create table public.coin_transactions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  amount         integer not null check (amount <> 0),
  balance_after  bigint not null,
  kind           text not null check (kind in ('purchase', 'spend', 'bonus', 'reversal')),
  description    text not null check (char_length(description) <= 200),
  ref            text unique,
  created_at     timestamptz not null default now()
);
create index coin_transactions_user_idx on public.coin_transactions (user_id, created_at desc);

-- Pedidos de compra com dinheiro real (criados pelo servidor com service_role)
create table public.coin_orders (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  package_id           text not null,
  coins                integer not null check (coins > 0),
  amount_cents         integer not null check (amount_cents > 0),
  currency             text not null default 'BRL',
  status               text not null default 'pending' check (status in ('pending', 'paid', 'refunded', 'cancelled')),
  provider             text not null default 'mercadopago',
  provider_payment_id  text unique,
  created_at           timestamptz not null default now(),
  paid_at              timestamptz
);
create index coin_orders_user_idx on public.coin_orders (user_id, created_at desc);

alter table public.wallets enable row level security;
alter table public.coin_transactions enable row level security;
alter table public.coin_orders enable row level security;
create policy "wallets: dono lê" on public.wallets for select to authenticated
  using (user_id = (select auth.uid()));
create policy "coin_transactions: dono lê" on public.coin_transactions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "coin_orders: dono lê" on public.coin_orders for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.wallets, public.coin_transactions, public.coin_orders from authenticated, anon;

-- Movimenta o saldo de forma atômica e idempotente (ref única). Interna.
create or replace function public.wallet_apply(p_user uuid, p_amount integer, p_kind text, p_description text, p_ref text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_balance bigint;
begin
  if p_ref is not null and exists (select 1 from public.coin_transactions where ref = p_ref) then
    select balance into v_balance from public.wallets where user_id = p_user;
    return coalesce(v_balance, 0);
  end if;
  insert into public.wallets (user_id) values (p_user) on conflict do nothing;
  select balance into v_balance from public.wallets where user_id = p_user for update;
  if v_balance + p_amount < 0 then
    raise exception 'insufficient_funds' using errcode = 'P0001', hint = 'Saldo de BroCoins insuficiente.';
  end if;
  v_balance := v_balance + p_amount;
  update public.wallets set balance = v_balance, updated_at = now() where user_id = p_user;
  insert into public.coin_transactions (user_id, amount, balance_after, kind, description, ref)
  values (p_user, p_amount, v_balance, p_kind, p_description, p_ref);
  return v_balance;
end $$;
revoke execute on function public.wallet_apply(uuid, integer, text, text, text) from public, anon, authenticated;

-- Cria a carteira (com bônus de boas-vindas, uma única vez) e devolve o saldo
create or replace function public.ensure_wallet()
returns bigint language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return public.wallet_apply(me, 150, 'bonus', 'Bônus de boas-vindas', 'welcome:' || me);
end $$;
revoke execute on function public.ensure_wallet() from public, anon;
grant execute on function public.ensure_wallet() to authenticated;

-- Pagamento aprovado (chamado só pelo webhook, com service_role)
create or replace function public.credit_coin_order(p_order uuid, p_payment_id text, p_amount_cents integer)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.coin_orders;
begin
  select * into o from public.coin_orders where id = p_order for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  if o.status = 'paid' then return; end if;
  if o.status <> 'pending' then raise exception 'order_not_pending' using errcode = 'P0001'; end if;
  if p_amount_cents < o.amount_cents then raise exception 'amount_mismatch' using errcode = 'P0001'; end if;
  update public.coin_orders
     set status = 'paid', provider_payment_id = p_payment_id, paid_at = now()
   where id = o.id;
  perform public.wallet_apply(o.user_id, o.coins, 'purchase',
    'Compra de ' || o.coins || ' BroCoins', 'order:' || o.id);
end $$;
revoke execute on function public.credit_coin_order(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.credit_coin_order(uuid, text, integer) to service_role;

-- Estorno / chargeback: retira as moedas (até o saldo disponível)
create or replace function public.reverse_coin_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.coin_orders;
  v_balance bigint;
  v_take integer;
begin
  select * into o from public.coin_orders where id = p_order for update;
  if not found or o.status <> 'paid' then return; end if;
  update public.coin_orders set status = 'refunded' where id = o.id;
  insert into public.wallets (user_id) values (o.user_id) on conflict do nothing;
  select balance into v_balance from public.wallets where user_id = o.user_id for update;
  v_take := least(o.coins, v_balance)::int;
  if v_take > 0 then
    perform public.wallet_apply(o.user_id, -v_take, 'reversal', 'Estorno de compra', 'reversal:' || o.id);
  end if;
end $$;
revoke execute on function public.reverse_coin_order(uuid) from public, anon, authenticated;
grant execute on function public.reverse_coin_order(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 5) Loja: itens de perfil
-- ---------------------------------------------------------------------
create table public.shop_items (
  id            text primary key check (id ~ '^[a-z0-9_]{3,40}$'),
  kind          text not null check (kind in ('decoration', 'effect', 'name_style')),
  name          text not null,
  description   text not null,
  price         integer not null check (price >= 0),
  premium_only  boolean not null default false,
  sort          integer not null default 0,
  active        boolean not null default true
);

insert into public.shop_items (id, kind, name, description, price, premium_only, sort) values
  ('deco_aura_roxa',  'decoration', 'Aura Roxa',        'Um anel roxo que gira em volta da sua foto.',          120, false, 10),
  ('deco_gelo',       'decoration', 'Anel de Gelo',     'Brilho gelado, direto da Antártida.',                  120, false, 20),
  ('deco_coracoes',   'decoration', 'Corações',         'Coraçõezinhos orbitando a sua foto.',                  180, false, 30),
  ('deco_arco_iris',  'decoration', 'Arco-íris',        'Todas as cores girando sem parar.',                    200, false, 40),
  ('deco_chamas',     'decoration', 'Chamas Roxas',     'Para quem está pegando fogo.',                          260, false, 50),
  ('deco_coroa',      'decoration', 'Coroa Imperial',   'Exclusivo do TalkBro Imperador.',                        0, true,  60),
  ('fx_neve',         'effect',     'Neve',             'Flocos de neve caindo no seu perfil.',                  150, false, 10),
  ('fx_brilhos',      'effect',     'Brilhos',          'Estrelinhas piscando pelo perfil.',                     150, false, 20),
  ('fx_coracoes',     'effect',     'Corações',         'Corações subindo pelo perfil.',                         200, false, 30),
  ('fx_aurora',       'effect',     'Aurora',           'Uma aurora boreal animada no fundo.',                   250, false, 40),
  ('fx_galaxia',      'effect',     'Galáxia',          'Exclusivo do TalkBro Imperador.',                         0, true,  50),
  ('name_roxo',       'name_style', 'Nome Ametista',    'Nome em degradê roxo. Exclusivo do Imperador.',           0, true,  10),
  ('name_por_do_sol', 'name_style', 'Nome Pôr do Sol',  'Nome em degradê laranja e rosa. Exclusivo do Imperador.', 0, true,  20),
  ('name_oceano',     'name_style', 'Nome Oceano',      'Nome em degradê azul. Exclusivo do Imperador.',           0, true,  30),
  ('name_ouro',       'name_style', 'Nome Dourado',     'Nome dourado e brilhante. Exclusivo do Imperador.',       0, true,  40),
  ('name_neon',       'name_style', 'Nome Neon',        'Nome com as cores em movimento. Exclusivo do Imperador.', 0, true,  50)
on conflict (id) do update set
  kind = excluded.kind, name = excluded.name, description = excluded.description,
  price = excluded.price, premium_only = excluded.premium_only, sort = excluded.sort;

create table public.user_items (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  item_id      text not null references public.shop_items (id) on delete cascade,
  acquired_at  timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.shop_items enable row level security;
alter table public.user_items enable row level security;
create policy "shop_items: todos leem" on public.shop_items for select to authenticated using (true);
create policy "user_items: dono lê" on public.user_items for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.shop_items, public.user_items from authenticated, anon;

-- Itens equipados e assinatura ficam no perfil (públicos), mas só as
-- funções abaixo escrevem nessas colunas (sem grant de update)
alter table public.profiles
  add column avatar_decoration text references public.shop_items (id) on delete set null,
  add column profile_effect    text references public.shop_items (id) on delete set null,
  add column name_style        text references public.shop_items (id) on delete set null,
  add column premium_until     timestamptz;

create or replace function public.is_premium(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select premium_until > now() from public.profiles where id = p_user), false);
$$;

create or replace function public.purchase_item(p_item text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  it public.shop_items;
  v_balance bigint;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into it from public.shop_items where id = p_item and active;
  if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
  if it.premium_only then
    raise exception 'premium_only' using errcode = 'P0001', hint = 'Esse item é exclusivo do TalkBro Imperador.';
  end if;
  if exists (select 1 from public.user_items where user_id = me and item_id = it.id) then
    raise exception 'already_owned' using errcode = 'P0001', hint = 'Você já tem esse item.';
  end if;
  v_balance := public.wallet_apply(me, -it.price, 'spend', 'Loja: ' || it.name, 'item:' || me || ':' || it.id);
  insert into public.user_items (user_id, item_id) values (me, it.id);
  return v_balance;
end $$;

-- Equipa (ou remove, com p_item nulo) um item no slot do tipo informado
create or replace function public.equip_item(p_kind text, p_item text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  it public.shop_items;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_kind not in ('decoration', 'effect', 'name_style') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_item is not null then
    select * into it from public.shop_items where id = p_item and kind = p_kind;
    if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
    if it.premium_only then
      if not public.is_premium(me) then
        raise exception 'premium_only' using errcode = 'P0001', hint = 'Esse item é exclusivo do TalkBro Imperador.';
      end if;
    elsif not exists (select 1 from public.user_items where user_id = me and item_id = it.id) then
      raise exception 'not_owned' using errcode = 'P0001', hint = 'Compre o item na loja antes de usar.';
    end if;
  end if;
  update public.profiles set
    avatar_decoration = case when p_kind = 'decoration' then p_item else avatar_decoration end,
    profile_effect    = case when p_kind = 'effect'     then p_item else profile_effect end,
    name_style        = case when p_kind = 'name_style' then p_item else name_style end
  where id = me;
end $$;

-- ---------------------------------------------------------------------
-- 6) TalkBro Imperador (assinatura paga com BroCoins)
--    m1 = 30 dias · 450   |   m3 = 90 dias · 1200   |   m12 = 365 dias · 4200
-- ---------------------------------------------------------------------
create or replace function public.buy_premium(p_plan text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_price integer;
  v_days integer;
  v_until timestamptz;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select price, days into v_price, v_days
    from (values ('m1', 450, 30), ('m3', 1200, 90), ('m12', 4200, 365)) as p(plan, price, days)
   where plan = p_plan;
  if v_price is null then raise exception 'invalid_plan' using errcode = '22023'; end if;

  perform public.wallet_apply(me, -v_price, 'spend', 'TalkBro Imperador · ' || v_days || ' dias', null);
  update public.profiles
     set premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => v_days)
   where id = me
   returning premium_until into v_until;
  -- Impulsos do Imperador acompanham a nova validade
  update public.server_boosts set expires_at = v_until
   where user_id = me and source = 'premium' and expires_at > now();
  return v_until;
end $$;

-- Impulsionar: 2 impulsos inclusos no Imperador, ou 300 BroCoins por 30 dias
create or replace function public.boost_server(p_server uuid, p_use_premium boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_until timestamptz;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_server_member(p_server, me) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if p_use_premium then
    select premium_until into v_until from public.profiles where id = me;
    if v_until is null or v_until <= now() then
      raise exception 'premium_only' using errcode = 'P0001', hint = 'Assine o Imperador para usar impulsos inclusos.';
    end if;
    if (select count(*) from public.server_boosts
         where user_id = me and source = 'premium' and expires_at > now()) >= 2 then
      raise exception 'no_premium_boosts' using errcode = 'P0001', hint = 'Você já usou os 2 impulsos do Imperador.';
    end if;
    insert into public.server_boosts (server_id, user_id, source, expires_at) values (p_server, me, 'premium', v_until);
  else
    perform public.wallet_apply(me, -300, 'spend', 'Impulso de servidor · 30 dias', null);
    insert into public.server_boosts (server_id, user_id, source, expires_at)
    values (p_server, me, 'coins', now() + interval '30 days');
  end if;
  return public.server_boost_count(p_server);
end $$;

-- Retira um impulso do Imperador (para usar em outro servidor)
create or replace function public.remove_premium_boost(p_boost uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.server_boosts
   where id = p_boost and user_id = auth.uid() and source = 'premium';
  if not found then raise exception 'boost_not_found' using errcode = 'P0002'; end if;
end $$;

-- Comunidades públicas, impulsionadas primeiro
create or replace function public.discover_servers(p_query text default null)
returns table (id uuid, name text, description text, icon_url text, banner_url text, member_count integer, boost_count integer)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.description, s.icon_url, s.banner_url, s.member_count, public.server_boost_count(s.id)
    from public.servers s
   where s.is_public
     and (coalesce(p_query, '') = ''
          or strpos(lower(s.name), lower(p_query)) > 0
          or strpos(lower(coalesce(s.description, '')), lower(p_query)) > 0)
   order by public.server_boost_level(s.id) desc, s.member_count desc
   limit 48;
$$;

-- ---------------------------------------------------------------------
-- 7) Chamadas em conversa privada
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
    when 'dmcall'  then public.is_dm_member(v_id)
                        and not public.is_blocked_between(auth.uid(), public.dm_other_member(v_id))
    when 'server'  then public.is_server_member(v_id)
    when 'user'    then v_id = auth.uid()
    when 'voice'   then public.has_channel_permission(v_id, 'connect_voice')
    else false
  end;
end $$;

-- Toca para a outra pessoa da conversa (aviso de chamada recebida)
create or replace function public.ring_dm_call(p_conversation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_other uuid;
  p public.profiles;
begin
  if me is null or not public.is_dm_member(p_conversation, me) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_other := public.dm_other_member(p_conversation, me);
  if v_other is null or public.is_blocked_between(me, v_other) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = me;
  perform realtime.send(
    jsonb_build_object(
      'conversation_id', p_conversation,
      'from_id', me,
      'from_name', coalesce(p.display_name, p.username::text),
      'from_avatar', p.avatar_url),
    'call', 'user:' || v_other, true);
end $$;

-- ---------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------
revoke execute on function public.purchase_item(text) from public, anon;
revoke execute on function public.equip_item(text, text) from public, anon;
revoke execute on function public.buy_premium(text) from public, anon;
revoke execute on function public.boost_server(uuid, boolean) from public, anon;
revoke execute on function public.remove_premium_boost(uuid) from public, anon;
revoke execute on function public.discover_servers(text) from public, anon;
revoke execute on function public.ring_dm_call(uuid) from public, anon;
revoke execute on function public.server_boost_count(uuid) from public, anon;
revoke execute on function public.server_boost_level(uuid) from public, anon;
revoke execute on function public.server_emoji_limit(uuid) from public, anon;
revoke execute on function public.is_premium(uuid) from public, anon;

grant execute on function public.purchase_item(text) to authenticated;
grant execute on function public.equip_item(text, text) to authenticated;
grant execute on function public.buy_premium(text) to authenticated;
grant execute on function public.boost_server(uuid, boolean) to authenticated;
grant execute on function public.remove_premium_boost(uuid) to authenticated;
grant execute on function public.discover_servers(text) to authenticated;
grant execute on function public.ring_dm_call(uuid) to authenticated;
grant execute on function public.server_boost_count(uuid) to authenticated;
grant execute on function public.server_boost_level(uuid) to authenticated;
grant execute on function public.server_emoji_limit(uuid) to authenticated;
grant execute on function public.is_premium(uuid) to authenticated;
