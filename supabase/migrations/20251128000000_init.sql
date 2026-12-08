-- Afterend initial schema
-- Tables: profiles, books, book_sources, reviews + book_stats view
-- All RLS enabled; writes restricted per spec.

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type public.user_role as enum ('user', 'admin');
create type public.book_format as enum ('ebook', 'print', 'both');
create type public.cover_source as enum ('google_books', 'open_library', 'manual');

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  role public.user_role not null default 'user',
  created_at timestamptz not null default now()
);

-- Auto-create profile on signup, reading display_name from user metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may update only their own display_name; role is immutable by them.
-- Column-level privilege: role is not updatable by authenticated users.
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- ---------- books ----------
create table public.books (
  id uuid primary key default gen_random_uuid(),
  isbn text unique,
  title text not null,
  author text,
  publisher text,
  category text,
  format public.book_format not null default 'print',
  year int,
  price numeric,
  synopsis text,
  cover_url text,
  cover_width int,
  cover_height int,
  cover_source public.cover_source,
  dominant_color text,
  text_color text,
  created_at timestamptz not null default now()
);

create table public.book_sources (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  label text not null,
  url text,
  created_at timestamptz not null default now()
);

create index book_sources_book_id_idx on public.book_sources (book_id);

-- ---------- reviews ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (book_id, user_id)
);

create index reviews_book_id_idx on public.reviews (book_id);

create or replace function public.touch_review_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Reviews cannot be moved to another book or reassigned to another user.
create or replace function public.enforce_review_immutables()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
     or new.book_id is distinct from old.book_id then
    raise exception 'review book_id and user_id are immutable';
  end if;
  return new;
end;
$$;

create trigger reviews_immutable_fields
  before update on public.reviews
  for each row execute function public.enforce_review_immutables();

create trigger reviews_updated_at
  before update on public.reviews
  for each row execute function public.touch_review_updated_at();

-- ---------- stats view ----------
create view public.book_stats
with (security_invoker = true)
as
select
  book_id,
  avg(rating)::numeric(3,2) as avg_rating,
  count(*)::int as review_count
from public.reviews
group by book_id;

-- ---------- admin helper ----------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Explicit table privileges (RLS policies below do the real enforcement).
grant select on public.books, public.book_sources, public.reviews to anon, authenticated;
grant insert, update, delete on public.books, public.book_sources, public.reviews to authenticated;
grant select, insert, update, delete on public.books, public.book_sources, public.reviews to service_role;

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.book_sources enable row level security;
alter table public.reviews enable row level security;

-- profiles: everyone can read id + display_name only.
-- Implement via a security-definer-free approach: restrict columns by granting
-- select on the two safe columns only (id is PK, needed for FK display joins).
revoke all on public.profiles from anon, authenticated;
grant select (id, display_name) on public.profiles to anon, authenticated;
grant insert (id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Even with column grants, add explicit policies so RLS is the enforcement layer.
create policy profiles_select on public.profiles
  for select to anon, authenticated
  using (true);

create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy profiles_update_own_name on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- books: readable by all, writable only by admin.
create policy books_select on public.books
  for select to anon, authenticated
  using (true);

create policy books_insert_admin on public.books
  for insert to authenticated
  with check (public.is_admin());

create policy books_update_admin on public.books
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy books_delete_admin on public.books
  for delete to authenticated
  using (public.is_admin());

create policy book_sources_select on public.book_sources
  for select to anon, authenticated
  using (true);

create policy book_sources_insert_admin on public.book_sources
  for insert to authenticated
  with check (public.is_admin());

create policy book_sources_update_admin on public.book_sources
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy book_sources_delete_admin on public.book_sources
  for delete to authenticated
  using (public.is_admin());

-- reviews
create policy reviews_select on public.reviews
  for select to anon, authenticated
  using (true);

create policy reviews_insert_own on public.reviews
  for insert to authenticated
  with check (auth.uid() = user_id);

-- Update: only own row; book_id/user_id immutability enforced by trigger above.
create policy reviews_update_own on public.reviews
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy reviews_delete_own_or_admin on public.reviews
  for delete to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- book_stats is a view; RLS on underlying reviews applies via security_invoker.
-- Explicit grant: default table privileges may not cover views.
grant select on public.book_stats to anon, authenticated;
