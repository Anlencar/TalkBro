-- =====================================================================
-- TalkBro · 0016 · ID público, "Sobre mim" colorido, bloqueios com aviso,
-- envio de BroCoins, link personalizado pago e ordem de canais/categorias
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) ID público (número de 9 dígitos, único e imutável)
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists public_id bigint;

create or replace function public.gen_public_id()
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare v bigint;
begin
  loop
    v := 100000000 + floor(random() * 900000000)::bigint;
    exit when not exists (select 1 from public.profiles where public_id = v);
  end loop;
  return v;
end $$;
revoke execute on function public.gen_public_id() from public, anon, authenticated;

update public.profiles set public_id = public.gen_public_id() where public_id is null;
alter table public.profiles alter column public_id set not null;
create unique index if not exists profiles_public_id_idx on public.profiles (public_id);

create or replace function public.profiles_set_public_id()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.public_id := public.gen_public_id();
  else
    new.public_id := old.public_id; -- nunca muda
  end if;
  return new;
end $$;
drop trigger if exists profiles_public_id on public.profiles;
create trigger profiles_public_id before insert or update of public_id on public.profiles
  for each row execute function public.profiles_set_public_id();

-- Contas de bot (criadas no portal /desenvolvedor). Não é editável pelo cliente.
alter table public.profiles add column if not exists is_bot boolean not null default false;

-- ---------------------------------------------------------------------
-- 2) "Sobre mim" colorido (Imperador)
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists bio_color  text check (bio_color  ~ '^#[0-9a-fA-F]{6}$'),
  add column if not exists bio_color2 text check (bio_color2 ~ '^#[0-9a-fA-F]{6}$');

create or replace function public.set_bio_colors(p_color text, p_color2 text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_color is not null and not public.is_premium(me) and not public.is_platform_admin(me) then
    raise exception 'premium_only' using errcode = 'P0001';
  end if;
  if (p_color is not null and p_color !~ '^#[0-9a-fA-F]{6}$') or (p_color2 is not null and p_color2 !~ '^#[0-9a-fA-F]{6}$') then
    raise exception 'invalid_color' using errcode = '22023';
  end if;
  update public.profiles
     set bio_color = p_color,
         bio_color2 = case when p_color is null then null else p_color2 end
   where id = me;
end $$;
revoke execute on function public.set_bio_colors(text, text) from public, anon;
grant execute on function public.set_bio_colors(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3) Bloqueios: quem manda mensagem descobre que foi bloqueado
-- ---------------------------------------------------------------------
-- 'none' | 'you' (eu bloqueei) | 'them' (a pessoa me bloqueou)
create or replace function public.block_state(p_other uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_other) then 'you'
    when exists (select 1 from public.user_blocks where blocker_id = p_other and blocked_id = auth.uid()) then 'them'
    else 'none' end;
$$;
revoke execute on function public.block_state(uuid) from public, anon;
grant execute on function public.block_state(uuid) to authenticated;

create or replace function public.direct_messages_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_other uuid;
begin
  new.author_id := auth.uid();
  new.created_at := now();
  new.edited_at := null;

  v_other := public.dm_other_member(new.conversation_id, new.author_id);
  if v_other is not null then
    if exists (select 1 from public.user_blocks where blocker_id = v_other and blocked_id = new.author_id) then
      raise exception 'blocked_by_user' using errcode = '42501',
        hint = 'Essa pessoa bloqueou você. A mensagem não foi entregue.';
    end if;
    if exists (select 1 from public.user_blocks where blocker_id = new.author_id and blocked_id = v_other) then
      raise exception 'you_blocked' using errcode = '42501',
        hint = 'Você bloqueou essa pessoa. Desbloqueie para conversar.';
    end if;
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

-- ---------------------------------------------------------------------
-- 4) Enviar BroCoins para outro usuário
-- ---------------------------------------------------------------------
alter table public.coin_transactions drop constraint if exists coin_transactions_kind_check;
alter table public.coin_transactions add constraint coin_transactions_kind_check
  check (kind in ('purchase', 'spend', 'bonus', 'reversal', 'sale', 'fee', 'transfer_in', 'transfer_out'));

create or replace function public.transfer_coins(p_to uuid, p_amount integer, p_note text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_ref text := 'tr:' || gen_random_uuid();
  v_note text := nullif(left(trim(coalesce(p_note, '')), 80), '');
  v_to_name text;
  v_me_name text;
  v_balance bigint;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_to is null or p_to = me then raise exception 'transfer_self' using errcode = '22023'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  select coalesce(display_name, username::text) into v_to_name from public.profiles where id = p_to;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  if public.is_blocked_between(me, p_to) then raise exception 'blocked' using errcode = '42501'; end if;
  if (select is_bot from public.profiles where id = p_to) then raise exception 'bot_target' using errcode = '22023'; end if;

  -- Limites contra abuso: 20 envios por hora e 200 mil por dia
  if (select count(*) from public.coin_transactions
       where user_id = me and kind = 'transfer_out' and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  if coalesce((select -sum(amount) from public.coin_transactions
       where user_id = me and kind = 'transfer_out' and created_at > now() - interval '1 day'), 0) + p_amount > 200000 then
    raise exception 'transfer_limit' using errcode = 'P0001';
  end if;

  select coalesce(display_name, username::text) into v_me_name from public.profiles where id = me;
  -- Trava as duas carteiras sempre na mesma ordem (evita deadlock)
  insert into public.wallets (user_id) values (me), (p_to) on conflict do nothing;
  perform 1 from public.wallets where user_id in (me, p_to) order by user_id for update;

  v_balance := public.wallet_apply(me, -p_amount, 'transfer_out',
    left('Enviado para ' || v_to_name || coalesce(' · ' || v_note, ''), 200), v_ref || ':out');
  perform public.wallet_apply(p_to, p_amount, 'transfer_in',
    left('Recebido de ' || v_me_name || coalesce(' · ' || v_note, ''), 200), v_ref || ':in');
  return v_balance;
end $$;
revoke execute on function public.transfer_coins(uuid, integer, text) from public, anon;
grant execute on function public.transfer_coins(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5) Link personalizado pago (admin da plataforma não paga)
-- ---------------------------------------------------------------------
revoke update (vanity_code) on public.servers from authenticated;

create or replace function public.set_server_vanity(p_server uuid, p_code text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_price constant integer := 500;
  v_code text := nullif(lower(trim(coalesce(p_code, ''))), '');
  v_old text;
  v_balance bigint;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select vanity_code::text into v_old from public.servers where id = p_server for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.has_server_permission(p_server, 'manage_server') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_code is not distinct from lower(v_old) then
    return null; -- nada mudou
  end if;
  if v_code is not null and not public.is_vanity_available(v_code, p_server) then
    raise exception 'vanity_taken' using errcode = '23505';
  end if;
  -- Cobrança só para definir/trocar (remover é grátis)
  if v_code is not null and not public.is_platform_admin(me) then
    v_balance := public.wallet_apply(me, -v_price, 'spend', left('Link personalizado: ' || v_code, 200), null);
  end if;
  update public.servers set vanity_code = v_code where id = p_server;
  return v_balance;
end $$;
revoke execute on function public.set_server_vanity(uuid, text) from public, anon;
grant execute on function public.set_server_vanity(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6) Arrastar canais e categorias na barra lateral
--    p_layout = [{"category": uuid|null, "channels": [uuid, ...]}, ...]
-- ---------------------------------------------------------------------
create or replace function public.reorder_server_layout(p_server uuid, p_layout jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g jsonb;
  v_cat uuid;
  v_cat_name text;
  v_ch uuid;
  v_gi integer := 0;
  v_pos integer := 0;
begin
  if not public.has_server_permission(p_server, 'manage_channels') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_layout) <> 'array' or jsonb_array_length(p_layout) > 100 then
    raise exception 'invalid_layout' using errcode = '22023';
  end if;

  for g in select value from jsonb_array_elements(p_layout) loop
    v_cat := nullif(g ->> 'category', '')::uuid;
    v_cat_name := null;
    if v_cat is not null then
      select name into v_cat_name from public.server_categories where id = v_cat and server_id = p_server;
      if not found then raise exception 'invalid_layout' using errcode = '22023'; end if;
      update public.server_categories set position = v_gi where id = v_cat;
      v_gi := v_gi + 1;
    end if;
    if jsonb_typeof(g -> 'channels') = 'array' then
      for v_ch in select (value #>> '{}')::uuid from jsonb_array_elements(g -> 'channels') loop
        update public.channels
           set position = v_pos, category = v_cat_name
         where id = v_ch and server_id = p_server;
        v_pos := v_pos + 1;
      end loop;
    end if;
  end loop;
end $$;
revoke execute on function public.reorder_server_layout(uuid, jsonb) from public, anon;
grant execute on function public.reorder_server_layout(uuid, jsonb) to authenticated;
