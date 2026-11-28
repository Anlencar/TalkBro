-- =====================================================================
-- TalkBro · 0014 · Criadores: molduras E efeitos, com imagem, GIF ou
-- vídeo, animações configuráveis e limites de criação
-- =====================================================================

-- Mídia e animação de cada item de criador
alter table public.shop_items
  add column media_type text not null default 'image' check (media_type in ('image', 'video')),
  add column anim jsonb check (anim is null or (jsonb_typeof(anim) = 'object' and pg_column_size(anim) <= 2048));

-- O perfil guarda uma cópia da mídia/animação do que está equipado,
-- para desenhar a moldura/efeito sem buscar o item toda vez
alter table public.profiles
  add column decoration_meta jsonb,
  add column effect_meta jsonb;

-- Arquivos: agora também vídeo (WebM com transparência ou MP4), até 4 MB
update storage.buckets
   set file_size_limit = 4194304,
       allowed_mime_types = array['image/png', 'image/gif', 'image/webp', 'video/webm', 'video/mp4']
 where id = 'frames';

-- ---------------------------------------------------------------------
-- Criação com limites:
--   * até 5 itens em análise ao mesmo tempo
--   * até 10 criações a cada 30 dias
--   * até 40 itens à venda por criador
-- ---------------------------------------------------------------------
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
  if p_anim is not null and (jsonb_typeof(p_anim) <> 'object' or pg_column_size(p_anim) > 2048) then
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

-- Compatibilidade: a função antiga vira atalho para moldura de imagem
create or replace function public.create_frame(p_name text, p_description text, p_price integer)
returns text language sql security definer set search_path = '' as $$
  select public.create_creator_item('decoration', p_name, p_description, p_price, 'image', null);
$$;

-- Equipar copia a mídia/animação para o perfil
create or replace function public.equip_item(p_kind text, p_item text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  it public.shop_items;
  v_meta jsonb;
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
    if it.creator_id is not null then
      v_meta := jsonb_build_object('media', it.media_type, 'anim', coalesce(it.anim, '{}'::jsonb));
    end if;
  end if;
  update public.profiles set
    avatar_decoration = case when p_kind = 'decoration' then p_item else avatar_decoration end,
    decoration_meta   = case when p_kind = 'decoration' then v_meta else decoration_meta end,
    profile_effect    = case when p_kind = 'effect' then p_item else profile_effect end,
    effect_meta       = case when p_kind = 'effect' then v_meta else effect_meta end,
    name_style        = case when p_kind = 'name_style' then p_item else name_style end
  where id = me;
end $$;

-- Recusar/remover também tira o efeito de quem estava usando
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
    update public.profiles set avatar_decoration = null, decoration_meta = null where avatar_decoration = it.id;
    update public.profiles set profile_effect = null, effect_meta = null where profile_effect = it.id;
  end if;
end $$;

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
    update public.profiles set avatar_decoration = null, decoration_meta = null where avatar_decoration = p_item;
    update public.profiles set profile_effect = null, effect_meta = null where profile_effect = p_item;
    delete from public.shop_items where id = p_item;
  end if;
end $$;

-- Listagens com tipo, mídia e animação
drop function if exists public.my_frames();
create or replace function public.my_frames()
returns table (id text, kind text, name text, description text, price integer, status text, reject_reason text,
               active boolean, media_type text, anim jsonb, sales bigint, earned bigint, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.name, i.description, i.price, i.status, i.reject_reason, i.active, i.media_type, i.anim,
         (select count(*) from public.user_items u where u.item_id = i.id and u.user_id <> i.creator_id),
         coalesce((select sum(t.amount) from public.coin_transactions t
                    where t.user_id = i.creator_id and t.kind = 'sale' and t.ref like 'sale:' || i.id || ':%'), 0),
         i.created_at
    from public.shop_items i
   where i.creator_id = auth.uid()
   order by i.created_at desc;
$$;

drop function if exists public.admin_pending_frames();
create or replace function public.admin_pending_frames()
returns table (id text, kind text, name text, description text, price integer, media_type text, anim jsonb,
               created_at timestamptz, creator_id uuid, creator_username text, creator_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select i.id, i.kind, i.name, i.description, i.price, i.media_type, i.anim, i.created_at,
           p.id, p.username::text, p.display_name
      from public.shop_items i join public.profiles p on p.id = i.creator_id
     where i.status = 'pending'
     order by i.created_at;
end $$;

-- Quanto falta para os limites (mostrado no estúdio)
create or replace function public.my_creator_quota()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pending', (select count(*) from public.shop_items where creator_id = auth.uid() and status = 'pending'),
    'month',   (select count(*) from public.shop_items where creator_id = auth.uid() and created_at > now() - interval '30 days'),
    'active',  (select count(*) from public.shop_items where creator_id = auth.uid() and active and status <> 'rejected'),
    'unlimited', public.is_platform_admin(),
    'creator',   public.is_creator());
$$;

revoke execute on function public.create_creator_item(text, text, text, integer, text, jsonb) from public, anon;
revoke execute on function public.my_frames() from public, anon;
revoke execute on function public.admin_pending_frames() from public, anon;
revoke execute on function public.my_creator_quota() from public, anon;
grant execute on function public.create_creator_item(text, text, text, integer, text, jsonb) to authenticated;
grant execute on function public.my_frames() to authenticated;
grant execute on function public.admin_pending_frames() to authenticated;
grant execute on function public.my_creator_quota() to authenticated;
