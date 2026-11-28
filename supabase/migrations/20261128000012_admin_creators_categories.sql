-- =====================================================================
-- TalkBro · 0012 · Sem bônus de cadastro, administração da plataforma,
-- molduras criadas por assinantes (com comissão) e categorias de canais
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Conta nova não ganha moedas: a carteira começa zerada
-- ---------------------------------------------------------------------
create or replace function public.ensure_wallet()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_balance bigint;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  insert into public.wallets (user_id) values (me) on conflict do nothing;
  select balance into v_balance from public.wallets where user_id = me;
  return coalesce(v_balance, 0);
end $$;

-- ---------------------------------------------------------------------
-- 2) Administradores da plataforma
--    Só entram por migração (sem escrita pelo app). Conta do dono: Kiso.
-- ---------------------------------------------------------------------
-- (a tabela platform_admins e is_platform_admin() já existem desde a 0001,
--  sem nenhuma política de escrita)
insert into public.platform_admins (user_id)
select u.id from auth.users u
 where lower(u.email) = 'quisofarm67@gmail.com'
   and exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;

-- Conta que recebe a comissão das vendas (o primeiro administrador)
create or replace function public.platform_fee_account()
returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from public.platform_admins order by created_at, user_id limit 1;
$$;
revoke execute on function public.platform_fee_account() from public, anon, authenticated;

-- Admin sempre tem o Imperador (inclusive para criar molduras)
alter table public.profiles add column creator_until timestamptz;
update public.profiles
   set premium_until = '2099-12-31T23:59:59Z', creator_until = '2099-12-31T23:59:59Z'
 where id in (select user_id from public.platform_admins);

create or replace function public.is_premium(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin(p_user)
      or coalesce((select premium_until > now() from public.profiles where id = p_user), false);
$$;

-- Pode criar e vender molduras: assinou 3 meses ou 1 ano (e está ativo) ou é admin
create or replace function public.is_creator(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin(p_user)
      or coalesce((select creator_until > now() and premium_until > now() from public.profiles where id = p_user), false);
$$;

-- Servidor oficial (marcado só por migração / admin)
alter table public.servers add column is_official boolean not null default false;
update public.servers s set is_official = true
 where s.id = 'de34ab76-d479-42e5-a1ce-d6deb7850ba8'
   and s.owner_id in (select user_id from public.platform_admins);

-- ---------------------------------------------------------------------
-- 3) Extrato: novos tipos (venda de moldura e comissão)
-- ---------------------------------------------------------------------
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.coin_transactions'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.coin_transactions drop constraint %I', c);
  end loop;
end $$;
alter table public.coin_transactions add constraint coin_transactions_kind_check
  check (kind in ('purchase', 'spend', 'bonus', 'reversal', 'sale', 'fee'));

-- Impulsos do admin são de graça e permanentes
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.server_boosts'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%source%'
  loop
    execute format('alter table public.server_boosts drop constraint %I', c);
  end loop;
end $$;
alter table public.server_boosts add constraint server_boosts_source_check
  check (source in ('premium', 'coins', 'admin'));

-- ---------------------------------------------------------------------
-- 4) Molduras criadas por assinantes
-- ---------------------------------------------------------------------
alter table public.shop_items
  add column creator_id    uuid references public.profiles (id) on delete set null,
  add column status        text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  add column reject_reason text check (char_length(reject_reason) <= 200),
  add column created_at    timestamptz not null default now();
create index shop_items_creator_idx on public.shop_items (creator_id) where creator_id is not null;
create index shop_items_pending_idx on public.shop_items (created_at) where status = 'pending';

drop policy if exists "shop_items: todos leem" on public.shop_items;
create policy "shop_items: aprovados, os próprios e admin" on public.shop_items for select to authenticated
  using (status = 'approved' or creator_id = (select auth.uid()) or public.is_platform_admin());

-- Arquivo da moldura: bucket público "frames", caminho = {item_id}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('frames', 'frames', true, 1048576, array['image/png', 'image/gif', 'image/webp'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_upload_frame(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shop_items i
     where i.id = p_name and i.creator_id = auth.uid() and i.status = 'pending'
  );
$$;
grant execute on function public.can_upload_frame(text) to authenticated;

create policy "frames: leitura pública" on storage.objects for select using (bucket_id = 'frames');
create policy "frames: criador envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'frames' and public.can_upload_frame(name));
create policy "frames: criador substitui" on storage.objects for update to authenticated
  using (bucket_id = 'frames' and public.can_upload_frame(name));

-- Cria o rascunho da moldura (fica "em análise" até o admin aprovar)
create or replace function public.create_frame(p_name text, p_description text, p_price integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_id text := 'ugc_' || replace(gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_creator(me) then
    raise exception 'creator_only' using errcode = 'P0001',
      hint = 'Assine o Imperador de 3 meses ou 1 ano para criar molduras.';
  end if;
  if char_length(trim(p_name)) not between 2 and 40 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if char_length(coalesce(p_description, '')) > 120 then raise exception 'invalid_description' using errcode = '22023'; end if;
  if p_price not between 50 and 5000 then raise exception 'invalid_price' using errcode = '22023'; end if;
  if (select count(*) from public.shop_items where creator_id = me and status = 'pending') >= 5 then
    raise exception 'too_many_pending' using errcode = 'P0001', hint = 'Você já tem 5 molduras em análise.';
  end if;
  insert into public.shop_items (id, kind, name, description, price, premium_only, sort, active, creator_id, status)
  values (v_id, 'decoration', trim(p_name), coalesce(trim(p_description), ''), p_price, false, 1000, true, me, 'pending');
  return v_id;
end $$;

-- Criador tira da venda (ou apaga, se ninguém comprou)
create or replace function public.remove_frame(p_item text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from public.shop_items where id = p_item and creator_id = me) then
    raise exception 'item_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.user_items where item_id = p_item and user_id <> me) then
    update public.shop_items set active = false where id = p_item;
  else
    update public.profiles set avatar_decoration = null where avatar_decoration = p_item;
    delete from public.shop_items where id = p_item;
  end if;
end $$;

-- Admin aprova ou recusa
create or replace function public.review_frame(p_item text, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare it public.shop_items;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into it from public.shop_items where id = p_item and creator_id is not null for update;
  if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
  if p_approve then
    update public.shop_items set status = 'approved', reject_reason = null where id = it.id;
    insert into public.user_items (user_id, item_id) values (it.creator_id, it.id) on conflict do nothing;
  else
    update public.shop_items set status = 'rejected', reject_reason = left(p_reason, 200) where id = it.id;
    update public.profiles set avatar_decoration = null where avatar_decoration = it.id;
  end if;
end $$;

-- Vendas do criador
create or replace function public.my_frames()
returns table (id text, name text, description text, price integer, status text, reject_reason text,
               active boolean, sales bigint, earned bigint, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.name, i.description, i.price, i.status, i.reject_reason, i.active,
         (select count(*) from public.user_items u where u.item_id = i.id and u.user_id <> i.creator_id),
         coalesce((select sum(t.amount) from public.coin_transactions t
                    where t.user_id = i.creator_id and t.kind = 'sale' and t.ref like 'sale:' || i.id || ':%'), 0),
         i.created_at
    from public.shop_items i
   where i.creator_id = auth.uid()
   order by i.created_at desc;
$$;

-- Fila de análise e números do admin
create or replace function public.admin_pending_frames()
returns table (id text, name text, description text, price integer, created_at timestamptz,
               creator_id uuid, creator_username text, creator_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select i.id, i.name, i.description, i.price, i.created_at, p.id, p.username::text, p.display_name
      from public.shop_items i join public.profiles p on p.id = i.creator_id
     where i.status = 'pending'
     order by i.created_at;
end $$;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users',         (select count(*) from public.profiles),
    'servers',       (select count(*) from public.servers),
    'paid_orders',   (select count(*) from public.coin_orders where status = 'paid'),
    'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.coin_orders where status = 'paid'),
    'coins_sold',    (select coalesce(sum(coins), 0) from public.coin_orders where status = 'paid'),
    'fees_earned',   (select coalesce(sum(amount), 0) from public.coin_transactions
                       where kind = 'fee' and user_id = public.platform_fee_account()),
    'premium_users', (select count(*) from public.profiles where premium_until > now()),
    'frames',        (select count(*) from public.shop_items where creator_id is not null and status = 'approved')
  );
end $$;

-- ---------------------------------------------------------------------
-- 5) Compra: molduras de criador dividem o valor (70% criador, 30% TalkBro).
--    Itens oficiais saem de graça para o admin.
-- ---------------------------------------------------------------------
create or replace function public.purchase_item(p_item text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  it public.shop_items;
  v_balance bigint;
  v_seller integer;
  v_fee_to uuid;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into it from public.shop_items where id = p_item and active and status = 'approved';
  if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
  if it.premium_only then
    raise exception 'premium_only' using errcode = 'P0001', hint = 'Esse item é exclusivo do TalkBro Imperador.';
  end if;
  if it.creator_id = me then
    raise exception 'own_item' using errcode = 'P0001', hint = 'Essa moldura é sua: ela já está liberada para você.';
  end if;
  if exists (select 1 from public.user_items where user_id = me and item_id = it.id) then
    raise exception 'already_owned' using errcode = 'P0001', hint = 'Você já tem esse item.';
  end if;

  if it.creator_id is null and public.is_platform_admin(me) then
    insert into public.user_items (user_id, item_id) values (me, it.id);
    select coalesce(balance, 0) into v_balance from public.wallets where user_id = me;
    return coalesce(v_balance, 0);
  end if;

  v_balance := public.wallet_apply(me, -it.price, 'spend', 'Loja: ' || it.name, 'item:' || me || ':' || it.id);
  insert into public.user_items (user_id, item_id) values (me, it.id);

  if it.creator_id is not null then
    v_seller := floor(it.price * 0.70)::int;
    if v_seller > 0 then
      perform public.wallet_apply(it.creator_id, v_seller, 'sale', 'Venda: ' || it.name,
                                  'sale:' || it.id || ':' || me);
    end if;
    v_fee_to := public.platform_fee_account();
    if v_fee_to is not null and it.price - v_seller > 0 then
      perform public.wallet_apply(v_fee_to, it.price - v_seller, 'fee', 'Comissão: ' || it.name,
                                  'fee:' || it.id || ':' || me);
    end if;
  end if;
  return v_balance;
end $$;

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
    select * into it from public.shop_items where id = p_item and kind = p_kind and status = 'approved';
    if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
    if it.premium_only then
      if not public.is_premium(me) then
        raise exception 'premium_only' using errcode = 'P0001', hint = 'Esse item é exclusivo do TalkBro Imperador.';
      end if;
    elsif not exists (select 1 from public.user_items where user_id = me and item_id = it.id)
          and it.creator_id is distinct from me then
      raise exception 'not_owned' using errcode = 'P0001', hint = 'Compre o item na loja antes de usar.';
    end if;
  end if;
  update public.profiles set
    avatar_decoration = case when p_kind = 'decoration' then p_item else avatar_decoration end,
    profile_effect    = case when p_kind = 'effect'     then p_item else profile_effect end,
    name_style        = case when p_kind = 'name_style' then p_item else name_style end
  where id = me;
end $$;

-- Imperador de 3 meses / 1 ano libera a criação de molduras pelo mesmo período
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
  if p_plan in ('m3', 'm12') then
    update public.profiles set creator_until = v_until where id = me;
  end if;
  update public.server_boosts set expires_at = v_until
   where user_id = me and source = 'premium' and expires_at > now();
  return v_until;
end $$;

-- Admin impulsiona de graça (permanente)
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
  if public.is_platform_admin(me) then
    insert into public.server_boosts (server_id, user_id, source, expires_at)
    values (p_server, me, 'admin', '2099-12-31T23:59:59Z');
    return public.server_boost_count(p_server);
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

-- Admin pode retirar os próprios impulsos
create or replace function public.remove_premium_boost(p_boost uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.server_boosts
   where id = p_boost and user_id = auth.uid() and source in ('premium', 'admin');
  if not found then raise exception 'boost_not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 6) Categorias de canais (podem existir vazias, como no Discord)
-- ---------------------------------------------------------------------
create table public.server_categories (
  id          uuid primary key default gen_random_uuid(),
  server_id   uuid not null references public.servers (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 48),
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);
create unique index server_categories_name_idx on public.server_categories (server_id, lower(name));

alter table public.server_categories enable row level security;
create policy "server_categories: membros leem" on public.server_categories for select to authenticated
  using (public.is_server_member(server_id));
create policy "server_categories: gestor cria" on public.server_categories for insert to authenticated
  with check (public.has_server_permission(server_id, 'manage_channels'));
revoke update, delete on public.server_categories from authenticated, anon;

-- Categorias que já existiam só como texto nos canais viram registros
insert into public.server_categories (server_id, name, position)
select server_id, category, row_number() over (partition by server_id order by min(position))
  from public.channels where category is not null
 group by server_id, category
on conflict do nothing;

create or replace function public.rename_category(p_category uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.server_categories;
begin
  select * into c from public.server_categories where id = p_category for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.has_server_permission(c.server_id, 'manage_channels') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(trim(p_name)) not between 1 and 48 then raise exception 'invalid_name' using errcode = '22023'; end if;
  update public.server_categories set name = trim(p_name) where id = c.id;
  update public.channels set category = trim(p_name) where server_id = c.server_id and category = c.name;
end $$;

-- Apagar categoria não apaga canais: eles ficam sem categoria
create or replace function public.delete_category(p_category uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.server_categories;
begin
  select * into c from public.server_categories where id = p_category for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.has_server_permission(c.server_id, 'manage_channels') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.channels set category = null where server_id = c.server_id and category = c.name;
  delete from public.server_categories where id = c.id;
end $$;

-- Ao criar canal com uma categoria nova, a categoria é registrada
create or replace function public.channels_register_category()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.category is not null then
    insert into public.server_categories (server_id, name, position)
    values (new.server_id, new.category,
            coalesce((select max(position) + 1 from public.server_categories where server_id = new.server_id), 0))
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger channels_register_category after insert or update of category on public.channels
  for each row execute function public.channels_register_category();

-- ---------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------
revoke execute on function public.is_platform_admin(uuid) from public, anon;
revoke execute on function public.is_creator(uuid) from public, anon;
revoke execute on function public.create_frame(text, text, integer) from public, anon;
revoke execute on function public.remove_frame(text) from public, anon;
revoke execute on function public.review_frame(text, boolean, text) from public, anon;
revoke execute on function public.my_frames() from public, anon;
revoke execute on function public.admin_pending_frames() from public, anon;
revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.rename_category(uuid, text) from public, anon;
revoke execute on function public.delete_category(uuid) from public, anon;
revoke execute on function public.channels_register_category() from public, anon, authenticated;

grant execute on function public.is_platform_admin(uuid) to authenticated;
grant execute on function public.is_creator(uuid) to authenticated;
grant execute on function public.create_frame(text, text, integer) to authenticated;
grant execute on function public.remove_frame(text) to authenticated;
grant execute on function public.review_frame(text, boolean, text) to authenticated;
grant execute on function public.my_frames() to authenticated;
grant execute on function public.admin_pending_frames() to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.rename_category(uuid, text) to authenticated;
grant execute on function public.delete_category(uuid) to authenticated;
