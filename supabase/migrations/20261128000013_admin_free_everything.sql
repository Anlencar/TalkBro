-- =====================================================================
-- TalkBro · 0013 · Conta administradora (Kizo) e tudo de graça para ela
-- =====================================================================

-- Conta do dono da plataforma (confirmada pelo dono: kizofarm67@gmail.com)
insert into public.platform_admins (user_id)
select u.id from auth.users u
 where lower(u.email) = 'kizofarm67@gmail.com'
   and exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;

-- Imperador e criação de molduras permanentes para o admin
update public.profiles
   set premium_until = '2099-12-31T23:59:59Z', creator_until = '2099-12-31T23:59:59Z'
 where id in (select user_id from public.platform_admins);

-- Servidor oficial do TalkBro
update public.servers set is_official = true
 where id = 'de34ab76-d479-42e5-a1ce-d6deb7850ba8'
   and owner_id in (select user_id from public.platform_admins);

-- Compra: admin pega qualquer item sem pagar (oficiais e de criadores).
-- Impulsos do admin já são de graça (boost_server, 0012).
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

  -- Admin leva qualquer item de graça (inclusive molduras de criadores)
  if public.is_platform_admin(me) then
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

