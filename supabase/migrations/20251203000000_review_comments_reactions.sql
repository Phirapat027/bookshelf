-- Review comments + emoji reactions (Afterend)

create table public.review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index review_comments_review_id_idx on public.review_comments (review_id);

create trigger review_comments_updated_at
  before update on public.review_comments
  for each row execute function public.touch_review_updated_at();

create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('review', 'comment')),
  target_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (target_type, target_id, user_id, emoji)
);

create index reactions_target_idx on public.reactions (target_type, target_id);
create index reactions_user_idx on public.reactions (user_id);

grant select on public.review_comments, public.reactions to anon, authenticated;
grant insert, update, delete on public.review_comments, public.reactions to authenticated;
grant select, insert, update, delete on public.review_comments, public.reactions to service_role;

alter table public.review_comments enable row level security;
alter table public.reactions enable row level security;

-- review_comments: public read; write own; delete own or admin.
create policy review_comments_select on public.review_comments
  for select to anon, authenticated
  using (true);

create policy review_comments_insert_own on public.review_comments
  for insert to authenticated
  with check (auth.uid() = user_id);

create policy review_comments_update_own on public.review_comments
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy review_comments_delete_own_or_admin on public.review_comments
  for delete to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- reactions: public read; insert/delete own only (toggle = insert or delete).
create policy reactions_select on public.reactions
  for select to anon, authenticated
  using (true);

create policy reactions_insert_own on public.reactions
  for insert to authenticated
  with check (auth.uid() = user_id);

create policy reactions_delete_own on public.reactions
  for delete to authenticated
  using (auth.uid() = user_id);
