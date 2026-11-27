-- Testes de RLS / permissões (pgTAP). Execute com: npm run test:db
-- (requer `supabase start` rodando localmente)
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- ---------------------------------------------------------------------
-- Usuários de teste (o trigger cria profiles + user_settings)
-- ---------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'dono@test.dev',   '{"username":"dono"}'),
  ('22222222-2222-2222-2222-222222222222', 'membro@test.dev', '{"username":"membro"}'),
  ('33333333-3333-3333-3333-333333333333', 'fora@test.dev',   '{"username":"fora"}');

select is((select count(*)::int from public.profiles where username in ('dono', 'membro', 'fora')), 3,
  'perfis criados automaticamente no cadastro');

select throws_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data)
     values ('44444444-4444-4444-4444-444444444444', 'dup@test.dev', '{"username":"DONO"}') $$,
  '23505', 'username_taken', 'username é único sem diferenciar maiúsculas');

-- Helper para agir como um usuário
create or replace function pg_temp.act_as(p uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
end $$;

-- ---------------------------------------------------------------------
-- Criação de servidor
-- ---------------------------------------------------------------------
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into public.servers (id, owner_id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Servidor Teste');

select is((select count(*)::int from public.channels where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 2,
  'servidor nasce com canais padrão');
select is((select count(*)::int from public.roles where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 3,
  'servidor nasce com cargos padrão');
select ok(public.is_server_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'dono vira membro');

-- Convite
insert into public.invitations (server_id, max_uses) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 1);
create temp table _code on commit drop as select code from public.invitations limit 1;
grant select on _code to authenticated;

-- ---------------------------------------------------------------------
-- Não-membro não vê nada
-- ---------------------------------------------------------------------
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.channels where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 0,
  'não-membro não lê canais');
select is((select count(*)::int from public.servers where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 0,
  'não-membro não vê servidor privado');

-- ---------------------------------------------------------------------
-- Entrada por convite (limite de 1 uso)
-- ---------------------------------------------------------------------
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select is(public.join_server_with_invite((select code from _code)), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  'membro entra com convite');
select is((select count(*)::int from public.channels where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 2,
  'membro lê canais');

select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select throws_ok(format('select public.join_server_with_invite(%L)', (select code from _code)),
  'P0001', 'invite_invalid', 'convite esgotado é recusado');

-- ---------------------------------------------------------------------
-- Autopromoção é bloqueada
-- ---------------------------------------------------------------------
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select throws_ok(
  $$ insert into public.member_roles (server_id, user_id, role_id)
     select server_id, '22222222-2222-2222-2222-222222222222', id from public.roles
      where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and name = 'Administrador' $$,
  '42501', null, 'membro não se promove a administrador');

select throws_ok(
  $$ insert into public.role_permissions (role_id, permission)
     select id, 'administrator' from public.roles
      where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and is_default $$,
  '42501', null, 'membro não altera permissões do cargo padrão');

-- ---------------------------------------------------------------------
-- Mensagens e silenciamento
-- ---------------------------------------------------------------------
insert into public.messages (channel_id, content)
select id, 'olá <@11111111-1111-1111-1111-111111111111>' from public.channels
 where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and type = 'text';
select is((select cardinality(mentions) from public.messages limit 1), 1, 'menção extraída no banco');

select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select is((select count(*)::int from public.notifications where type = 'mention'), 1, 'mencionado recebe notificação');
select lives_ok($$ select public.mute_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 10, 'teste') $$,
  'dono silencia membro');

select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select throws_ok(
  $$ insert into public.messages (channel_id, content)
     select id, 'não deveria' from public.channels
      where server_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and type = 'text' $$,
  '42501', null, 'membro silenciado não envia mensagens');

select * from finish();
rollback;
