-- Short-Form Content Manager
-- Initial Postgres schema, Row Level Security policies, and atomic scheduler claim RPC

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Shared updated_at trigger function
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. content_items
-- -----------------------------------------------------------------------------
create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  hook text,
  script text,
  stage text not null default 'idea'
    check (stage in ('idea', 'scripting', 'filming', 'editing', 'ready', 'posted')),
  tags text[] not null default '{}'::text[],
  video_key text,
  thumbnail_key text,
  video_duration_sec double precision
    check (video_duration_sec is null or video_duration_sec >= 0),
  video_size_bytes bigint
    check (video_size_bytes is null or video_size_bytes > 0),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index content_items_user_stage_idx
  on public.content_items (user_id, stage);

create index content_items_user_created_at_idx
  on public.content_items (user_id, created_at desc);

create trigger set_content_items_updated_at
  before update on public.content_items
  for each row
  execute function public.set_updated_at();

alter table public.content_items enable row level security;

create policy "content_items_select_own"
  on public.content_items
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "content_items_insert_own"
  on public.content_items
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "content_items_update_own"
  on public.content_items
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "content_items_delete_own"
  on public.content_items
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 2. platform_posts
-- -----------------------------------------------------------------------------
create table public.platform_posts (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references public.content_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null
    check (platform in ('instagram', 'youtube', 'facebook', 'tiktok')),
  enabled boolean not null default false,
  title text,
  caption text,
  hashtags text[] not null default '{}'::text[],
  platform_options jsonb not null default '{}'::jsonb,
  scheduled_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'queued', 'processing', 'published', 'failed')),
  container_id text,
  platform_post_id text,
  published_url text,
  error_message text,
  attempts integer not null default 0
    check (attempts >= 0),
  published_at timestamptz,
  views integer check (views is null or views >= 0),
  likes integer check (likes is null or likes >= 0),
  comments integer check (comments is null or comments >= 0),
  shares integer check (shares is null or shares >= 0),
  learnings text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint platform_posts_content_item_platform_unique unique (content_item_id, platform)
);

create index platform_posts_status_scheduled_at_idx
  on public.platform_posts (status, scheduled_at);

create index platform_posts_user_platform_status_idx
  on public.platform_posts (user_id, platform, status);

create index platform_posts_content_item_idx
  on public.platform_posts (content_item_id);

create trigger set_platform_posts_updated_at
  before update on public.platform_posts
  for each row
  execute function public.set_updated_at();

alter table public.platform_posts enable row level security;

create policy "platform_posts_select_own"
  on public.platform_posts
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "platform_posts_insert_own"
  on public.platform_posts
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.content_items ci
      where ci.id = platform_posts.content_item_id
        and ci.user_id = auth.uid()
    )
  );

create policy "platform_posts_update_own"
  on public.platform_posts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.content_items ci
      where ci.id = platform_posts.content_item_id
        and ci.user_id = auth.uid()
    )
  );

create policy "platform_posts_delete_own"
  on public.platform_posts
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 3. social_accounts
-- -----------------------------------------------------------------------------
create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null
    check (platform in ('instagram', 'youtube', 'facebook', 'tiktok')),
  external_account_id text,
  account_name text,
  account_handle text,
  access_token_enc text,
  refresh_token_enc text,
  token_expires_at timestamptz,
  scopes text[] not null default '{}'::text[],
  status text not null default 'disconnected'
    check (status in ('connected', 'expired', 'disconnected')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint social_accounts_user_platform_unique unique (user_id, platform)
);

create trigger set_social_accounts_updated_at
  before update on public.social_accounts
  for each row
  execute function public.set_updated_at();

alter table public.social_accounts enable row level security;

create policy "social_accounts_select_own"
  on public.social_accounts
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "social_accounts_insert_own"
  on public.social_accounts
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "social_accounts_update_own"
  on public.social_accounts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "social_accounts_delete_own"
  on public.social_accounts
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 4. publish_logs (append-only audit & idempotency log)
-- -----------------------------------------------------------------------------
create table public.publish_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform_post_id uuid not null references public.platform_posts(id) on delete cascade,
  execution_id text,
  action text not null,
  status text not null,
  response_summary jsonb,
  error_message text,
  created_at timestamptz not null default timezone('utc', now())
);

create index publish_logs_post_created_at_idx
  on public.publish_logs (platform_post_id, created_at desc);

create unique index publish_logs_execution_post_action_uidx
  on public.publish_logs (execution_id, platform_post_id, action)
  where execution_id is not null;

alter table public.publish_logs enable row level security;

create policy "publish_logs_select_own"
  on public.publish_logs
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "publish_logs_insert_own"
  on public.publish_logs
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.platform_posts pp
      where pp.id = publish_logs.platform_post_id
        and pp.user_id = auth.uid()
    )
  );

create policy "publish_logs_update_own"
  on public.publish_logs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "publish_logs_delete_own"
  on public.publish_logs
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- Atomic scheduler claim RPC (service_role only)
-- -----------------------------------------------------------------------------
create or replace function public.claim_due_platform_posts(p_limit integer default 10)
returns setof public.platform_posts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 100));
begin
  return query
  with due_posts as (
    select pp.id
    from public.platform_posts pp
    where pp.enabled = true
      and pp.status = 'scheduled'
      and pp.scheduled_at is not null
      and pp.scheduled_at <= timezone('utc', now())
    order by pp.scheduled_at asc
    limit v_limit
    for update skip locked
  )
  update public.platform_posts p
  set
    status = 'queued',
    attempts = p.attempts + 1,
    updated_at = timezone('utc', now())
  from due_posts
  where p.id = due_posts.id
  returning p.*;
end;
$$;

revoke all on function public.claim_due_platform_posts(integer) from public;
revoke all on function public.claim_due_platform_posts(integer) from anon;
revoke all on function public.claim_due_platform_posts(integer) from authenticated;
grant execute on function public.claim_due_platform_posts(integer) to service_role;
