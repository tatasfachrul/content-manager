-- Short-Form Content Manager
-- Tag external_channel_posts with external_account_id for safe account-switch cleanup

alter table public.external_channel_posts
  add column if not exists external_account_id text;

create index if not exists external_channel_posts_user_platform_account_idx
  on public.external_channel_posts (user_id, platform, external_account_id);

update public.external_channel_posts ecp
set external_account_id = sa.external_account_id
from public.social_accounts sa
where sa.user_id = ecp.user_id
  and sa.platform = ecp.platform
  and ecp.external_account_id is null
  and sa.external_account_id is not null;
