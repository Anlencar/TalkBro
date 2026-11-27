-- =====================================================================
-- TalkBro · 0007 · Storage: buckets, limites e políticas
--   avatars        público   5 MB   imagens   {user_id}/...
--   banners        público  10 MB   imagens   {user_id}/...
--   server-assets  público  10 MB   imagens   {server_id}/...
--   attachments    PRIVADO  25 MB   lista     {channel_id}/{user_id}/... | dm/{conversation_id}/{user_id}/...
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
  ('banners', 'banners', true, 10485760, array['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
  ('server-assets', 'server-assets', true, 10485760, array['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
  ('attachments', 'attachments', false, 26214400, array[
    'image/png', 'image/jpeg', 'image/gif', 'image/webp',
    'video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/webm',
    'application/pdf', 'text/plain', 'application/zip'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Converte texto em uuid sem lançar erro
create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- Pode ler um anexo a partir do caminho?
create or replace function public.can_read_attachment(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_name))[1] = 'dm'
      then public.is_dm_member(public.try_uuid((storage.foldername(p_name))[2]))
    else public.has_channel_permission(public.try_uuid((storage.foldername(p_name))[1]), 'view_channel')
  end;
$$;

-- Pode enviar um anexo para este caminho?
create or replace function public.can_upload_attachment(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_name))[1] = 'dm'
      then (storage.foldername(p_name))[3] = auth.uid()::text
           and public.is_dm_member(public.try_uuid((storage.foldername(p_name))[2]))
    else (storage.foldername(p_name))[2] = auth.uid()::text
         and public.has_channel_permission(public.try_uuid((storage.foldername(p_name))[1]), 'attach_files')
  end;
$$;

-- ---------------------------------------------------------------------
-- avatars / banners — cada usuário escreve apenas na própria pasta
-- ---------------------------------------------------------------------
create policy "avatars/banners: leitura pública" on storage.objects for select
  using (bucket_id in ('avatars', 'banners', 'server-assets'));

create policy "avatars/banners: dono envia" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'banners') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars/banners: dono substitui" on storage.objects for update to authenticated
  using (bucket_id in ('avatars', 'banners') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars/banners: dono remove" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'banners') and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- server-assets — quem tem manage_server
-- ---------------------------------------------------------------------
create policy "server-assets: gestor envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'server-assets'
    and public.has_server_permission(public.try_uuid((storage.foldername(name))[1]), 'manage_server'));
create policy "server-assets: gestor substitui" on storage.objects for update to authenticated
  using (bucket_id = 'server-assets'
    and public.has_server_permission(public.try_uuid((storage.foldername(name))[1]), 'manage_server'));
create policy "server-assets: gestor remove" on storage.objects for delete to authenticated
  using (bucket_id = 'server-assets'
    and public.has_server_permission(public.try_uuid((storage.foldername(name))[1]), 'manage_server'));

-- ---------------------------------------------------------------------
-- attachments — privado; acesso segue as permissões do canal / DM
-- ---------------------------------------------------------------------
create policy "attachments: quem pode ver lê" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.can_read_attachment(name));
create policy "attachments: quem pode anexar envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.can_upload_attachment(name));
create policy "attachments: autor remove" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and owner_id = (select auth.uid())::text);
