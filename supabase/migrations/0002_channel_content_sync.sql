-- Short-Form Content Manager
-- Phase 5: Unified Channel Content Hub & Metrics Sync schema + RLS

-- -----------------------------------------------------------------------------
-- 1. Extend platform_posts with metrics sync metadata
-- -----------------------------------------------------------------------------
alter table public.platform_posts
  add column if not exists metrics_synced_at timestamptz,
  add column if not exists metrics_source text not null default 'manual'
    check (metrics_source in ('manual', 'synced'));

create index if not exists platform_posts_user_platform_post_id_idx
  on public.platform_posts (user_id, platform, platform_post_id)
  where platform_post_id is not null;

-- -----------------------------------------------------------------------------
-- 2. Extend social_accounts with channel sync tracking
-- -----------------------------------------------------------------------------
alter table public.social_accounts
  add column if not exists last_synced_at timestamptz,
  add column if not exists last_sync_error text;

-- -----------------------------------------------------------------------------
-- 3. Create external_channel_posts (owner-locked remote channel post cache)
-- -----------------------------------------------------------------------------
create table if not exists public.external_channel_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null
    check (platform in ('instagram', 'youtube', 'facebook', 'tiktok')),
  external_post_id text not null,
  linked_platform_post_id uuid references public.platform_posts(id) on delete set null,
  title text,
  caption text,
  media_type text,
  status text not null default 'published'
    check (status in ('published', 'scheduled')),
  published_url text,
  thumbnail_url text,
  duration_sec double precision
    check (duration_sec is null or duration_sec >= 0),
  published_at timestamptz,
  scheduled_at timestamptz,
  views bigint check (views is null or views >= 0),
  likes bigint check (likes is null or likes >= 0),
  comments bigint check (comments is null or comments >= 0),
  shares bigint check (shares is null or shares >= 0),
  raw_metadata jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint external_channel_posts_user_platform_ext_unique
    unique (user_id, platform, external_post_id)
);

create index if not exists external_channel_posts_user_status_time_idx
  on public.external_channel_posts (user_id, status, published_at desc, scheduled_at desc);

create index if not exists external_channel_posts_linked_post_idx
  on public.external_channel_posts (linked_platform_post_id)
  where linked_platform_post_id is not null;

create trigger set_external_channel_posts_updated_at
  before update on public.external_channel_posts
  for each row
  execute function public.set_updated_at();

alter table public.external_channel_posts enable row level security;

create policy "external_channel_posts_select_own"
  on public.external_channel_posts
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "external_channel_posts_insert_own"
  on public.external_channel_posts
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      linked_platform_post_id is null
      or exists (
        select 1
        from public.platform_posts pp
        where pp.id = external_channel_posts.linked_platform_post_id
          and pp.user_id = auth.uid()
      )
    )
  );

create policy "external_channel_posts_update_own"
  on public.external_channel_posts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      linked_platform_post_id is null
      or exists (
        select 1
        from public.platform_posts pp
        where pp.id = external_channel_posts.linked_platform_post_id
          and pp.user_id = auth.uid()
      )
    )
  );

create policy "external_channel_posts_delete_own"
  on public.external_channel_posts
  for delete
  to authenticated
  using (auth.uid() = user_id);
