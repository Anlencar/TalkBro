-- =====================================================================
-- TalkBro · 0009 · Endurecimento de privilégios
-- O Supabase concede EXECUTE em funções a anon/authenticated por padrão.
-- Aqui retiramos tudo de anon e liberamos somente o necessário.
-- As funções de checagem continuam disponíveis para "authenticated",
-- pois as políticas RLS as executam com o papel do usuário.
-- =====================================================================

revoke execute on all functions in schema public from anon, public;

grant execute on function public.is_username_available(text) to anon;
grant execute on function public.get_invite_preview(text) to anon;

-- Funções puramente internas: nem usuários autenticados chamam via RPC
revoke execute on function public.create_notification(uuid, public.notification_type, text, text, text, uuid, uuid, jsonb) from authenticated;
revoke execute on function public.log_moderation(uuid, uuid, public.moderation_action_type, text, uuid, timestamptz, jsonb) from authenticated;
revoke execute on function public.handle_new_user() from authenticated;

-- Novas funções não ficam expostas a anon automaticamente
alter default privileges in schema public revoke execute on functions from anon, public;
