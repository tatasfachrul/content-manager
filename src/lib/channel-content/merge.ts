import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  listAccountSyncStates,
  listPublicAccounts,
} from '@/lib/accounts/store';
import { parsePendingAccountSwitch } from '@/lib/accounts/switch';
import { getPlatformEnvStatus } from '@/lib/env';
import {
  SOCIAL_PLATFORMS,
  type ChannelContentResponse,
  type ChannelContentSort,
  type ChannelContentStatus,
  type ChannelContentSummary,
  type ChannelMetricsSummary,
  type ChannelPlatformBreakdown,
  type ChannelSyncOverview,
  type ContentItemWithPlatforms,
  type ExternalChannelPost,
  type LinkableContentOption,
  type MergedChannelItem,
  type PlatformPost,
  type PublishStatus,
  type SocialAccountPublic,
  type SocialPlatform,
} from '@/types/content';

const PLATFORM_ORDER = new Map<SocialPlatform, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index])
);

const ORIGIN_PLATFORM_NAMES: Record<SocialPlatform, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
};

export interface ChannelContentFilters {
  source?: 'all' | 'app' | 'external';
  status?: 'all' | ChannelContentStatus;
  platform?: SocialPlatform;
  search?: string;
  sort?: ChannelContentSort;
}

export function computeMetricsSummary(input: {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}): ChannelMetricsSummary {
  const { views, likes, comments, shares } = input;
  const hasAnyEngagement =
    likes !== null || comments !== null || shares !== null;
  const engagement = hasAnyEngagement
    ? (likes ?? 0) + (comments ?? 0) + (shares ?? 0)
    : null;
  const engagementRate =
    views !== null && views > 0 && engagement !== null
      ? engagement / views
      : null;

  return {
    views,
    likes,
    comments,
    shares,
    engagement,
    engagementRate,
  };
}

function mapPublishStatusToChannelStatus(
  status: PublishStatus
): ChannelContentStatus {
  if (status === 'published') return 'published';
  if (status === 'scheduled') return 'scheduled';
  if (status === 'failed') return 'failed';
  return 'processing';
}

function deriveOverallAppStatus(
  counts: Record<ChannelContentStatus, number>
): ChannelContentStatus {
  if (counts.published > 0) return 'published';
  if (counts.scheduled > 0) return 'scheduled';
  if (counts.processing > 0) return 'processing';
  return 'failed';
}

function pickPrimaryTimestamp(posts: PlatformPost[], fallbackIso: string): {
  timestamp: string;
  kind: 'published' | 'scheduled' | 'updated';
} {
  let latestPublished: { iso: string; ms: number } | null = null;
  let earliestScheduled: { iso: string; ms: number } | null = null;

  for (const post of posts) {
    if (post.status === 'published' && post.published_at) {
      const ms = Date.parse(post.published_at);
      if (!Number.isNaN(ms) && (!latestPublished || ms > latestPublished.ms)) {
        latestPublished = { iso: post.published_at, ms };
      }
    }
    if (post.scheduled_at) {
      const ms = Date.parse(post.scheduled_at);
      if (
        !Number.isNaN(ms) &&
        (!earliestScheduled || ms < earliestScheduled.ms)
      ) {
        earliestScheduled = { iso: post.scheduled_at, ms };
      }
    }
  }

  if (latestPublished) {
    return { timestamp: latestPublished.iso, kind: 'published' };
  }
  if (earliestScheduled) {
    return { timestamp: earliestScheduled.iso, kind: 'scheduled' };
  }
  return { timestamp: fallbackIso, kind: 'updated' };
}

function normalizeVisibility(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'public' || trimmed === 'unlisted' || trimmed === 'private') {
    return trimmed;
  }
  return null;
}

function getScopeWarning(
  platform: SocialPlatform,
  account: SocialAccountPublic | null
): string | null {
  if (!account || account.status !== 'connected') {
    return null;
  }
  const scopes = Array.isArray(account.scopes) ? account.scopes : [];
  if (
    platform === 'instagram' &&
    !scopes.includes('instagram_manage_insights')
  ) {
    return 'Instagram views and shares require instagram_manage_insights (set META_ENABLE_IG_INSIGHTS=true and reconnect in Connections).';
  }
  if (platform === 'tiktok' && !scopes.includes('video.list')) {
    return 'TikTok channel sync requires video.list scope (set TIKTOK_ENABLE_VIDEO_LIST=true and reconnect in Connections).';
  }
  return null;
}

function sortChannelItems(
  items: MergedChannelItem[],
  sort: ChannelContentSort
): MergedChannelItem[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    if (sort === 'views_desc') {
      return (b.metrics.views ?? -1) - (a.metrics.views ?? -1);
    }
    if (sort === 'engagement_desc') {
      return (b.metrics.engagement ?? -1) - (a.metrics.engagement ?? -1);
    }
    if (sort === 'comments_desc') {
      return (b.metrics.comments ?? -1) - (a.metrics.comments ?? -1);
    }

    const msA = a.primaryTimestamp ? Date.parse(a.primaryTimestamp) : 0;
    const msB = b.primaryTimestamp ? Date.parse(b.primaryTimestamp) : 0;
    const safeA = Number.isNaN(msA) ? 0 : msA;
    const safeB = Number.isNaN(msB) ? 0 : msB;
    return sort === 'date_asc' ? safeA - safeB : safeB - safeA;
  });
  return sorted;
}

export async function getMergedChannelContent(params: {
  supabase: SupabaseClient;
  userId: string;
  filters?: ChannelContentFilters;
}): Promise<ChannelContentResponse> {
  const { supabase, userId, filters = {} } = params;

  const [contentResp, publicAccounts, syncStates, externalResp] =
    await Promise.all([
      supabase
        .from('content_items')
        .select('*, platform_posts(*)')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false }),
      listPublicAccounts(supabase, userId),
      listAccountSyncStates(supabase, userId),
      supabase
        .from('external_channel_posts')
        .select('*')
        .eq('user_id', userId)
        .order('published_at', { ascending: false, nullsFirst: false }),
    ]);

  if (contentResp.error) {
    throw new Error(
      `Failed to load content items: ${contentResp.error.message}`
    );
  }

  let migrationWarning: string | null = null;
  let externalRows: ExternalChannelPost[] = [];

  if (externalResp.error) {
    if (
      externalResp.error.code === '42P01' ||
      externalResp.error.code === 'PGRST205'
    ) {
      migrationWarning =
        'Run supabase/migrations/0002_channel_content_sync.sql in Supabase to enable external channel post caching and sync.';
    } else {
      throw new Error(
        `Failed to load synced channel posts: ${externalResp.error.message}`
      );
    }
  } else {
    externalRows = (externalResp.data ?? []) as ExternalChannelPost[];
  }

  const externalByLinkedPostId = new Map<string, ExternalChannelPost>();
  const unlinkedExternalRows: ExternalChannelPost[] = [];

  for (const ext of externalRows) {
    if (ext.linked_platform_post_id) {
      externalByLinkedPostId.set(ext.linked_platform_post_id, ext);
    } else {
      unlinkedExternalRows.push(ext);
    }
  }

  const contentRows = (contentResp.data ?? []) as ContentItemWithPlatforms[];
  const linkableContentItems: LinkableContentOption[] = [];
  const mergedItems: MergedChannelItem[] = [];

  for (const item of contentRows) {
    const sortedPosts = [...(item.platform_posts ?? [])].sort((a, b) => {
      const orderA = PLATFORM_ORDER.get(a.platform) ?? 99;
      const orderB = PLATFORM_ORDER.get(b.platform) ?? 99;
      return orderA - orderB;
    });

    const activePosts = sortedPosts.filter((post) => post.status !== 'draft');
    const publishedPlatforms = activePosts
      .filter((post) => post.status === 'published')
      .map((post) => post.platform);

    linkableContentItems.push({
      id: item.id,
      title: item.title,
      stage: item.stage,
      publishedPlatforms,
    });

    if (activePosts.length === 0) {
      continue;
    }

    const statusCounts: Record<ChannelContentStatus, number> = {
      published: 0,
      scheduled: 0,
      processing: 0,
      failed: 0,
    };

    let viewsSum = 0;
    let likesSum = 0;
    let commentsSum = 0;
    let sharesSum = 0;
    let hasViews = false;
    let hasLikes = false;
    let hasComments = false;
    let hasShares = false;
    let thumbnailUrl: string | null = null;

    const breakdown: ChannelPlatformBreakdown[] = activePosts.map((post) => {
      const mappedStatus = mapPublishStatusToChannelStatus(post.status);
      statusCounts[mappedStatus] += 1;

      const linkedExt = externalByLinkedPostId.get(post.id);
      if (!thumbnailUrl && linkedExt?.thumbnail_url) {
        thumbnailUrl = linkedExt.thumbnail_url;
      }

      const views = typeof post.views === 'number' ? post.views : null;
      const likes = typeof post.likes === 'number' ? post.likes : null;
      const comments = typeof post.comments === 'number' ? post.comments : null;
      const shares = typeof post.shares === 'number' ? post.shares : null;

      if (views !== null) {
        viewsSum += views;
        hasViews = true;
      }
      if (likes !== null) {
        likesSum += likes;
        hasLikes = true;
      }
      if (comments !== null) {
        commentsSum += comments;
        hasComments = true;
      }
      if (shares !== null) {
        sharesSum += shares;
        hasShares = true;
      }

      const postOptions =
        post.platform_options &&
        typeof post.platform_options === 'object' &&
        !Array.isArray(post.platform_options)
          ? (post.platform_options as Record<string, unknown>)
          : null;

      return {
        platformPostId: post.id,
        platform: post.platform,
        status: post.status,
        scheduledAt: post.scheduled_at,
        publishedAt: post.published_at,
        publishedUrl: post.published_url,
        metrics: computeMetricsSummary({ views, likes, comments, shares }),
        metricsSource: post.metrics_source ?? 'manual',
        metricsSyncedAt: post.metrics_synced_at ?? null,
        errorMessage: post.error_message,
        visibility: normalizeVisibility(postOptions?.privacyStatus),
      };
    });

    const primary = pickPrimaryTimestamp(activePosts, item.updated_at);
    const aggregatedMetrics = computeMetricsSummary({
      views: hasViews ? viewsSum : null,
      likes: hasLikes ? likesSum : null,
      comments: hasComments ? commentsSum : null,
      shares: hasShares ? sharesSum : null,
    });

    mergedItems.push({
      id: `app:${item.id}`,
      source: 'app',
      expandable: true,
      title: item.title,
      caption: item.hook || item.script || null,
      tags: Array.isArray(item.tags) ? item.tags : [],
      mediaType: item.video_key ? 'short-form' : null,
      thumbnailUrl,
      status: deriveOverallAppStatus(statusCounts),
      statusCounts,
      primaryTimestamp: primary.timestamp,
      primaryTimestampKind: primary.kind,
      platforms: breakdown.map((b) => b.platform),
      metrics: aggregatedMetrics,
      contentItemId: item.id,
      externalRecordId: null,
      externalPostId: null,
      publishedUrl: null,
      originRemark: null,
      breakdown,
    });
  }

  for (const ext of unlinkedExternalRows) {
    const statusCounts: Record<ChannelContentStatus, number> = {
      published: ext.status === 'published' ? 1 : 0,
      scheduled: ext.status === 'scheduled' ? 1 : 0,
      processing: 0,
      failed: 0,
    };

    const primaryTimestamp =
      ext.status === 'scheduled'
        ? ext.scheduled_at ?? ext.published_at ?? ext.last_synced_at
        : ext.published_at ?? ext.scheduled_at ?? ext.last_synced_at;

    const metrics = computeMetricsSummary({
      views: typeof ext.views === 'number' ? ext.views : null,
      likes: typeof ext.likes === 'number' ? ext.likes : null,
      comments: typeof ext.comments === 'number' ? ext.comments : null,
      shares: typeof ext.shares === 'number' ? ext.shares : null,
    });

    const fallbackTitle =
      ext.title?.trim() ||
      (ext.caption
        ? ext.caption.split(/\r?\n/)[0]?.trim().slice(0, 100) || null
        : null) ||
      `${ORIGIN_PLATFORM_NAMES[ext.platform]} post (${ext.external_post_id.slice(0, 8)})`;

    const visibility = normalizeVisibility(ext.raw_metadata?.privacyStatus);

    mergedItems.push({
      id: `ext:${ext.id}`,
      source: 'external',
      expandable: false,
      title: fallbackTitle,
      caption: ext.caption,
      tags: [],
      mediaType: ext.media_type,
      visibility,
      thumbnailUrl: ext.thumbnail_url,
      status: ext.status,
      statusCounts,
      primaryTimestamp,
      primaryTimestampKind:
        ext.status === 'scheduled' ? 'scheduled' : 'published',
      platforms: [ext.platform],
      metrics,
      contentItemId: null,
      externalRecordId: ext.id,
      externalPostId: ext.external_post_id,
      publishedUrl: ext.published_url,
      originRemark: `Posted via ${ORIGIN_PLATFORM_NAMES[ext.platform]} app`,
      breakdown: [],
    });
  }

  const normalizedSearch = filters.search?.trim().toLowerCase() || '';
  const filteredItems = mergedItems.filter((item) => {
    if (filters.source && filters.source !== 'all') {
      if (item.source !== filters.source) return false;
    }

    if (filters.status && filters.status !== 'all') {
      if (item.status !== filters.status && item.statusCounts[filters.status] === 0) {
        return false;
      }
    }

    if (filters.platform) {
      if (!item.platforms.includes(filters.platform)) return false;
    }

    if (normalizedSearch) {
      const inTitle = item.title.toLowerCase().includes(normalizedSearch);
      const inCaption =
        item.caption?.toLowerCase().includes(normalizedSearch) ?? false;
      const inTags = item.tags.some((t) =>
        t.toLowerCase().includes(normalizedSearch)
      );
      const inRemark =
        item.originRemark?.toLowerCase().includes(normalizedSearch) ?? false;
      if (!inTitle && !inCaption && !inTags && !inRemark) return false;
    }

    return true;
  });

  const sortedItems = sortChannelItems(
    filteredItems,
    filters.sort ?? 'date_desc'
  );

  const summary: ChannelContentSummary = {
    totalItems: sortedItems.length,
    appManagedCount: 0,
    externalCount: 0,
    publishedCount: 0,
    scheduledCount: 0,
    totalViews: 0,
    totalEngagement: 0,
    totalComments: 0,
  };

  for (const item of sortedItems) {
    if (item.source === 'app') summary.appManagedCount += 1;
    else summary.externalCount += 1;

    if (item.status === 'published') summary.publishedCount += 1;
    if (item.status === 'scheduled') summary.scheduledCount += 1;

    summary.totalViews += item.metrics.views ?? 0;
    summary.totalEngagement += item.metrics.engagement ?? 0;
    summary.totalComments += item.metrics.comments ?? 0;
  }

  const accountByPlatform = new Map<SocialPlatform, SocialAccountPublic>(
    publicAccounts.map((account) => [account.platform, account])
  );

  const channels: ChannelSyncOverview[] = SOCIAL_PLATFORMS.map((platform) => {
    const account = accountByPlatform.get(platform) ?? null;
    const syncState = syncStates.get(platform);
    const envStatus = getPlatformEnvStatus(platform);

    return {
      platform,
      configured: envStatus.configured,
      accountStatus: account ? account.status : 'not_connected',
      accountName: account?.account_name ?? null,
      accountHandle: account?.account_handle ?? null,
      lastSyncedAt: syncState?.lastSyncedAt ?? null,
      lastSyncError: syncState?.lastSyncError ?? null,
      scopeWarning: getScopeWarning(platform, account),
      pendingAccountSwitch: parsePendingAccountSwitch(account?.metadata),
    };
  });

  return {
    items: sortedItems,
    summary,
    channels,
    linkableContentItems,
    migrationWarning,
  };
}
