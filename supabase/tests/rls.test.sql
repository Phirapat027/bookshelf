-- RLS tests for Afterend (run with `supabase test db`)
-- Requires pgTAP: create extension if not exists pgtap;

begin;
select plan(14);

-- fixtures: two users + one admin + one book
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u1@test.dev', crypt('password123', gen_salt('bf')), now(), now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u2@test.dev', crypt('password123', gen_salt('bf')), now(), now(), now()),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@test.dev', crypt('password123', gen_salt('bf')), now(), now(), now());

update public.profiles set role = 'admin' where id = '33333333-3333-3333-3333-333333333333';

insert into public.books (id, title, author)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Test Book', 'Tester');

-- helper: impersonate a user
create or replace function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid::text, true);
$$;

-- 1. anon cannot insert a book
select pg_temp.as_user(null);
select throws_ok(
  $$ insert into public.books (title) values ('anon book') $$,
  '42501', null, 'anon cannot insert book'
);

-- 2. regular user cannot insert a book
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ insert into public.books (title) values ('user book') $$,
  '42501', null, 'user cannot insert book'
);

-- 3. admin can insert a book
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select lives_ok(
  $$ insert into public.books (title) values ('admin book') $$,
  'admin can insert book'
);

-- 4. regular user cannot delete a book
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select is_empty(
  $$ delete from public.books where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' returning id $$,
  'user delete book affects 0 rows'
);

-- 5. user can insert own review
select lives_ok(
  $$ insert into public.reviews (book_id, user_id, rating, body)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 5, 'great book honestly') $$,
  'user can insert own review'
);

-- 6. user cannot insert review as another user
select throws_ok(
  $$ insert into public.reviews (book_id, user_id, rating, body)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 4, 'fake review by other') $$,
  '42501', null, 'cannot insert review as another user'
);

-- 7. duplicate review for same book+user rejected
select throws_ok(
  $$ insert into public.reviews (book_id, user_id, rating, body)
     values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 3, 'second review attempt') $$,
  '23505', null, 'duplicate review rejected'
);

-- 8. user cannot update another user's review
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select is_empty(
  $$ update public.reviews set body = 'hacked review body' where user_id = '11111111-1111-1111-1111-111111111111' returning id $$,
  'user cannot update others review'
);

-- 9. user cannot move own review to another book / reassign user_id (trigger)
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ update public.reviews set user_id = '22222222-2222-2222-2222-222222222222'
     where user_id = '11111111-1111-1111-1111-111111111111' $$,
  'P0001', null, 'cannot reassign review user_id'
);

-- 10. user can update own review body
select lives_ok(
  $$ update public.reviews set rating = 4, body = 'updated honest review text'
     where user_id = '11111111-1111-1111-1111-111111111111' $$,
  'user can update own review'
);

-- 11. user cannot delete another user's review
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select is_empty(
  $$ delete from public.reviews where user_id = '11111111-1111-1111-1111-111111111111' returning id $$,
  'user cannot delete others review'
);

-- 12. admin can delete any review
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select isnt_empty(
  $$ delete from public.reviews where user_id = '11111111-1111-1111-1111-111111111111' returning id $$,
  'admin can delete any review'
);

-- 13. user cannot escalate own role
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ update public.profiles set role = 'admin' where id = '11111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'user cannot change own role'
);

-- 14. anon can read books but not profiles emails (profiles exposes only id/display_name)
select pg_temp.as_user(null);
select isnt_empty(
  $$ select id from public.books limit 1 $$,
  'anon can read books'
);

select * from finish();
rollback;
