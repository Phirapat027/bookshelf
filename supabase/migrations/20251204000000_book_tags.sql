alter table public.books
  add column if not exists tags text[] not null default '{}';
