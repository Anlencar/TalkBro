-- =====================================================================
-- TalkBro · 0015 · Camadas (assets extras) nas criações
--   Arquivo principal: frames/{id}
--   Camadas:           frames/{id}__1 … frames/{id}__5
--   A configuração (posição, keyframes…) vai em shop_items.anim.layers
-- =====================================================================

-- Animação maior (camadas com linha do tempo própria)
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.shop_items'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%anim%'
  loop
    execute format('alter table public.shop_items drop constraint %I', c);
  end loop;
end $$;
alter table public.shop_items add constraint shop_items_anim_check
  check (anim is null or (jsonb_typeof(anim) = 'object' and pg_column_size(anim) <= 8192));

-- O criador pode enviar o arquivo principal e até 5 camadas do item em análise
create or replace function public.can_upload_frame(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shop_items i
     where i.creator_id = auth.uid() and i.status = 'pending'
       and (p_name = i.id or p_name ~ ('^' || i.id || '__[1-5]$'))
  );
$$;

-- Mesmo create_creator_item, aceitando a configuração maior
create or replace function public.create_creator_item(
  p_kind text, p_name text, p_description text, p_price integer, p_media text, p_anim jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_id text := 'ugc_' || replace(gen_random_uuid()::text, '-', '');
  v_admin boolean := public.is_platform_admin(me);
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_creator(me) then
    raise exception 'creator_only' using errcode = 'P0001',
      hint = 'Assine o Imperador de 3 meses ou 1 ano para criar.';
  end if;
  if p_kind not in ('decoration', 'effect') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  if p_media not in ('image', 'video') then raise exception 'invalid_media' using errcode = '22023'; end if;
  if char_length(trim(p_name)) not between 2 and 40 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if char_length(coalesce(p_description, '')) > 120 then raise exception 'invalid_description' using errcode = '22023'; end if;
  if p_price not between 50 and 5000 then raise exception 'invalid_price' using errcode = '22023'; end if;
  if p_anim is not null and (jsonb_typeof(p_anim) <> 'object' or pg_column_size(p_anim) > 8192) then
    raise exception 'invalid_anim' using errcode = '22023';
  end if;
  if p_anim ? 'layers' and (jsonb_typeof(p_anim -> 'layers') <> 'array' or jsonb_array_length(p_anim -> 'layers') > 5) then
    raise exception 'invalid_anim' using errcode = '22023';
  end if;

  if not v_admin then
    if (select count(*) from public.shop_items where creator_id = me and status = 'pending') >= 5 then
      raise exception 'too_many_pending' using errcode = 'P0001', hint = 'Você já tem 5 criações em análise.';
    end if;
    if (select count(*) from public.shop_items where creator_id = me and created_at > now() - interval '30 days') >= 10 then
      raise exception 'monthly_limit' using errcode = 'P0001', hint = 'Limite de 10 criações a cada 30 dias.';
    end if;
    if (select count(*) from public.shop_items where creator_id = me and active and status <> 'rejected') >= 40 then
      raise exception 'total_limit' using errcode = 'P0001', hint = 'Limite de 40 itens à venda. Tire algum da loja.';
    end if;
  end if;

  insert into public.shop_items (id, kind, name, description, price, premium_only, sort, active, creator_id, status, media_type, anim)
  values (v_id, p_kind, trim(p_name), coalesce(trim(p_description), ''), p_price, false, 1000, true, me, 'pending', p_media, p_anim);
  return v_id;
end $$;
