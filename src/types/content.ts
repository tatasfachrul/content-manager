export const CONTENT_STAGES = [
  'idea',
  'scripting',
  'filming',
  'editing',
  'ready',
  'posted',
] as const;

export type ContentStage = (typeof CONTENT_STAGES)[number];

export const SOCIAL_PLATFORMS = [
  'instagram',
  'youtube',
  'facebook',
  'tiktok',
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const PUBLISH_STATUSES = [
  'draft',
  'scheduled',
  'queued',
  'processing',
  'published',
  'failed',
] as const;

export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

export const ACCOUNT_STATUSES = [
  'connected',
  'expired',
  'disconnected',
] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface InstagramOptions {
  shareToFeed?: boolean;
  thumbOffsetMs?: number;
  locationId?: string;
  collaborators?: string[];
}

export interface FacebookOptions {
  title?: string;
  allowRemix?: boolean;
}

export interface YouTubeOptions {
  privacyStatus?: 'private' | 'unlisted' | 'public';
  madeForKids?: boolean;
  categoryId?: string;
  notifySubscribers?: boolean;
  appendShortsTag?: boolean;
}

export interface TikTokOptions {
  postMode?: 'direct_post' | 'inbox_draft';
  privacyLevel?:
    | 'PUBLIC_TO_EVERYONE'
    | 'MUTUAL_FOLLOW_FRIENDS'
    | 'FOLLOWER_OF_CREATOR'
    | 'SELF_ONLY';
  disableDuet?: boolean;
  disableStitch?: boolean;
  disableComment?: boolean;
  brandContentToggle?: boolean;
  brandOrganicToggle?: boolean;
}

export interface PlatformOptionsByPlatform {
  instagram: InstagramOptions;
  facebook: FacebookOptions;
  youtube: YouTubeOptions;
  tiktok: TikTokOptions;
}

export type PlatformOptions =
  | InstagramOptions
  | FacebookOptions
  | YouTubeOptions
  | TikTokOptions;

export interface ContentItem {
  id: string;
  user_id: string;
  title: string;
  hook: string | null;
  script: string | null;
  stage: ContentStage;
  tags: string[];
  video_key: string | null;
  thumbnail_key: string | null;
  video_duration_sec: number | null;
  video_size_bytes: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlatformPost<P extends SocialPlatform = SocialPlatform> {
  id: string;
  content_item_id: string;
  user_id: string;
  platform: P;
  enabled: boolean;
  title: string | null;
  caption: string | null;
  hashtags: string[];
  platform_options: PlatformOptionsByPlatform[P];
  scheduled_at: string | null;
  status: PublishStatus;
  container_id: string | null;
  platform_post_id: string | null;
  published_url: string | null;
  error_message: string | null;
  attempts: number;
  published_at: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  learnings: string | null;
  created_at: string;
  updated_at: string;
}

export interface SocialAccountPublic {
  id: string;
  user_id: string;
  platform: SocialPlatform;
  external_account_id: string | null;
  account_name: string | null;
  account_handle: string | null;
  token_expires_at: string | null;
  scopes: string[];
  status: AccountStatus;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface PublishLog {
  id: string;
  user_id: string;
  platform_post_id: string;
  execution_id: string | null;
  action: string;
  status: string;
  response_summary: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string;
}

export interface ContentItemWithPlatforms extends ContentItem {
  platform_posts: PlatformPost[];
}
