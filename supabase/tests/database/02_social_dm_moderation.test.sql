-- Testes de amizades, DMs, bloqueios, moderação e autorização Realtime (pgTAP)
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a1111111-1111-1111-1111-111111111111', 'ana@test.dev',  '{"username":"ana"}'),
  ('b2222222-2222-2222-2222-222222222222', 'beto@test.dev', '{"username":"beto"}'),
  ('c3333333-3333-3333-3333-333333333333', 'caio@test.dev', '{"username":"caio"}');

create or replace function pg_temp.act_as(p uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
end $$;

-- ---------------------------------------------------------------------
-- Amizade
-- ---------------------------------------------------------------------
select pg_temp.act_as('a1111111-1111-1111-1111-111111111111');
insert into public.friendship_requests (sender_id, receiver_id)
values ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222');

select throws_ok(
  $$ insert into public.friendship_requests (sender_id, receiver_id)
     values ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222') $$,
  '23505', null, 'não duplica solicitação pendente');

select throws_ok(
  $$ select public.respond_friend_request((select id from public.friendship_requests limit 1), true) $$,
  '42501', 'forbidden', 'remetente não aceita a própria solicitação');

select pg_temp.act_as('b2222222-2222-2222-2222-222222222222');
select lives_ok($$ select public.respond_friend_request((select id from public.friendship_requests limit 1), true) $$,
  'destinatário aceita');
select ok(public.are_friends('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'), 'viraram amigos');
select is((select count(*)::int from public.notifications where type = 'friend_request'), 1, 'beto foi notificado');

-- ---------------------------------------------------------------------
-- DMs
-- ---------------------------------------------------------------------
select pg_temp.act_as('a1111111-1111-1111-1111-111111111111');
create temp table _dm on commit drop as
  select public.get_or_create_dm('b2222222-2222-2222-2222-222222222222') as id;
grant select on _dm to authenticated;

select is(public.get_or_create_dm('b2222222-2222-2222-2222-222222222222'), (select id from _dm), 'conversa 1:1 é única');
insert into public.direct_messages (conversation_id, content) values ((select id from _dm), 'oi beto');

select pg_temp.act_as('b2222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.direct_messages), 1, 'participante lê a DM');
select is((select unread_count from public.dm_conversations_overview()), 1, 'contagem de não lidas');

select pg_temp.act_as('c3333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.direct_messages), 0, 'terceiro não lê a DM');
select throws_ok(
  format('insert into public.direct_messages (conversation_id, content) values (%L, %L)', (select id from _dm), 'intruso'),
  '42501', null, 'terceiro não escreve na DM');

-- Realtime: autorização por tópico
select ok(not public.can_access_realtime_topic('dm:' || (select id from _dm)), 'terceiro não assina o tópico da DM');
select ok(not public.can_access_realtime_topic('user:a1111111-1111-1111-1111-111111111111'), 'não assina tópico de outro usuário');

-- Bloqueio
select pg_temp.act_as('b2222222-2222-2222-2222-222222222222');
insert into public.user_blocks (blocker_id, blocked_id)
values ('b2222222-2222-2222-2222-222222222222', 'a1111111-1111-1111-1111-111111111111');
select ok(not public.are_friends('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'),
  'bloqueio desfaz a amizade');

select pg_temp.act_as('a1111111-1111-1111-1111-111111111111');
select throws_ok(
  format('insert into public.direct_messages (conversation_id, content) values (%L, %L)', (select id from _dm), 'oi?'),
  '42501', 'blocked', 'bloqueado não envia DM');

-- ---------------------------------------------------------------------
-- Moderação com hierarquia
-- ---------------------------------------------------------------------
select pg_temp.act_as('a1111111-1111-1111-1111-111111111111');
insert into public.servers (id, owner_id, name, is_public)
values ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'a1111111-1111-1111-1111-111111111111', 'Clã', true);

select pg_temp.act_as('c3333333-3333-3333-3333-333333333333');
select lives_ok($$ select public.join_public_server('dddddddd-dddd-dddd-dddd-dddddddddddd') $$, 'entra em servidor público');
select throws_ok($$ select public.kick_member('dddddddd-dddd-dddd-dddd-dddddddddddd', 'a1111111-1111-1111-1111-111111111111') $$,
  '42501', 'cannot_target_owner', 'membro não expulsa o dono');

select pg_temp.act_as('a1111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.ban_member('dddddddd-dddd-dddd-dddd-dddddddddddd', 'c3333333-3333-3333-3333-333333333333', 'spam') $$,
  'dono bane membro');

select pg_temp.act_as('c3333333-3333-3333-3333-333333333333');
select throws_ok($$ select public.join_public_server('dddddddd-dddd-dddd-dddd-dddddddddddd') $$,
  '42501', 'banned', 'banido não volta');

select * from finish();
rollback;
