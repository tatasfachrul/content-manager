import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getAccountWithTokens,
  updateAccountSyncState,
} from '@/lib/accounts/store';
import {
  ensureFreshAccount,
  getPublisher,
  sanitizePlatformError,
  type ChannelPostItem,
} from '@/lib/publishers';
import {
  SOCIAL_PLATFORMS,
  type PlatformPost,
  type PlatformSyncResult,
  type SocialPlatform,
} from '@/types/content';

export function extractCanonicalPostKey(
  platform: SocialPlatform,
  urlOrId: string | null | undefined
): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.replace(/\/+$/, '');

    if (platform === 'youtube') {
      if (parsed.hostname.includes('youtu.be')) {
        const id = pathname.split('/').filter(Boolean)[0];
        return id ? id.toLowerCase() : null;
      }
      const shortsMatch = /\/shorts\/([^/?#]+)/i.exec(pathname);
      if (shortsMatch?.[1]) return shortsMatch[1].toLowerCase();
      const vParam = parsed.searchParams.get('v');
      if (vParam) return vParam.trim().toLowerCase();
      return pathname.toLowerCase() || null;
    }

    if (platform === 'instagram') {
      const match = /\/(?:reel|reels|p|tv)\/([^/?#]+)/i.exec(pathname);
      if (match?.[1]) return `ig:${match[1].toLowerCase()}`;
      return pathname.toLowerCase() || null;
    }

    if (platform === 'facebook') {
      const reelMatch = /\/reel\/([^/?#]+)/i.exec(pathname);
      if (reelMatch?.[1]) return reelMatch[1].toLowerCase();
      const videosMatch = /\/videos\/([^/?#]+)/i.exec(pathname);
      if (videosMatch?.[1]) return videosMatch[1].toLowerCase();
      const vParam = parsed.searchParams.get('v');
      if (vParam) return vParam.trim().toLowerCase();
      return pathname.toLowerCase() || null;
    }

    if (platform === 'tiktok') {
      const match = /\/video\/(\d+)/i.exec(pathname);
      if (match?.[1]) return match[1].toLowerCase();
      return pathname.toLowerCase() || null;
    }

    return pathname.toLowerCase() || null;
  } catch {
    return trimmed.toLowerCase();
  }
}

function matchRemotePost(
  remote: ChannelPostItem,
  platformPosts: PlatformPost[],
  existingLinkedByExtId: Map<string, string>,
  platform: SocialPlatform
): PlatformPost | null {
  const postById = new Map(platformPosts.map((p) => [p.id, p]));

  const existingLinkedId = existingLinkedByExtId.get(remote.externalPostId);
  if (existingLinkedId && postById.has(existingLinkedId)) {
    return postById.get(existingLinkedId) ?? null;
  }

  for (const post of platformPosts) {
    if (
      post.platform_post_id &&
      post.platform_post_id.trim() === remote.externalPostId
    ) {
      return post;
    }
  }

  const remoteKey = extractCanonicalPostKey(platform, remote.publishedUrl);
  if (remoteKey) {
    for (const post of platformPosts) {
      const postKey = extractCanonicalPostKey(platform, post.published_url);
      if (postKey && postKey === remoteKey) {
        return post;
      }
    }
  }

  return null;
}

export async function syncConnectedChannels(params: {
  supabase: SupabaseClient;
  userId: string;
  platform?: SocialPlatform;
}): Promise<{ results: PlatformSyncResult[]; syncedAt: string }> {
  const { supabase, userId, platform } = params;
  const targetPlatforms = platform ? [platform] : [...SOCIAL_PLATFORMS];
  const syncedAt = new Date().toISOString();
  const results: PlatformSyncResult[] = [];

  for (const targetPlatform of targetPlatforms) {
    const publisher = getPublisher(targetPlatform);

    if (!publisher.isConfigured()) {
      results.push({
        platform: targetPlatform,
        status: 'skipped',
        fetchedCount: 0,
        matchedCount: 0,
        externalCount: 0,
        warnings: ['Platform environment variables are not configured.'],
        error: null,
      });
      continue;
    }

    const account = await getAccountWithTokens(supabase, userId, targetPlatform);
    if (!account || account.status !== 'connected' || !account.access_token) {
      results.push({
        platform: targetPlatform,
        status: 'skipped',
        fetchedCount: 0,
        matchedCount: 0,
        externalCount: 0,
        warnings: [
          account?.status === 'expired'
            ? 'OAuth token expired. Reconnect in Connections.'
            : 'Account is not connected.',
        ],
        error: null,
      });
      continue;
    }

    try {
      const freshAccount = await ensureFreshAccount(supabase, account, publisher);
      const { posts, warnings } = await publisher.listChannelPosts({
        account: freshAccount,
        maxResults: targetPlatform === 'youtube' ? 200 : 50,
      });

      const { data: platformPostsData, error: ppError } = await supabase
        .from('platform_posts')
        .select('*')
        .eq('user_id', userId)
        .eq('platform', targetPlatform);

      if (ppError) {
        throw new Error(`Failed to load platform posts: ${ppError.message}`);
      }

      const platformPosts = (platformPostsData ?? []) as PlatformPost[];

      const { data: existingExternalData, error: extFetchError } = await supabase
        .from('external_channel_posts')
        .select('external_post_id, linked_platform_post_id')
        .eq('user_id', userId)
        .eq('platform', targetPlatform);

      if (extFetchError) {
        throw new Error(
          `Database table external_channel_posts is unavailable. Apply migration 0002_channel_content_sync.sql (${extFetchError.message}).`
        );
      }

      const existingLinkedByExtId = new Map<string, string>();
      for (const row of (existingExternalData ?? []) as Array<{
        external_post_id: string;
        linked_platform_post_id: string | null;
      }>) {
        if (row.linked_platform_post_id) {
          existingLinkedByExtId.set(
            row.external_post_id,
            row.linked_platform_post_id
          );
        }
      }

      let matchedCount = 0;
      let externalCount = 0;

      const upsertRows: Array<Record<string, unknown>> = [];

      for (const remote of posts) {
        const matched = matchRemotePost(
          remote,
          platformPosts,
          existingLinkedByExtId,
          targetPlatform
        );

        if (matched) {
          matchedCount += 1;
          const postPatch: Record<string, unknown> = {
            metrics_synced_at: syncedAt,
            metrics_source: 'synced',
          };

          // Only overwrite metrics that the upstream API actually returned.
          if (remote.views !== null) postPatch.views = remote.views;
          if (remote.likes !== null) postPatch.likes = remote.likes;
          if (remote.comments !== null) postPatch.comments = remote.comments;
          if (remote.shares !== null) postPatch.shares = remote.shares;

          if (!matched.platform_post_id) {
            postPatch.platform_post_id = remote.externalPostId;
          }
          if (!matched.published_url && remote.publishedUrl) {
            postPatch.published_url = remote.publishedUrl;
          }
          if (!matched.published_at && remote.publishedAt) {
            postPatch.published_at = remote.publishedAt;
          }
          if (
            remote.status === 'published' &&
            (matched.status === 'scheduled' ||
              matched.status === 'queued' ||
              matched.status === 'processing')
          ) {
            postPatch.status = 'published';
          }

          const { error: ppUpdateError } = await supabase
            .from('platform_posts')
            .update(postPatch)
            .eq('id', matched.id)
            .eq('user_id', userId);

          if (ppUpdateError) {
            warnings.push(
              `Synced ${targetPlatform} post ${remote.externalPostId}, but failed to update local metrics: ${sanitizePlatformError(ppUpdateError)}`
            );
          }
        } else {
          externalCount += 1;
        }

        upsertRows.push({
          user_id: userId,
          platform: targetPlatform,
          external_account_id: freshAccount.external_account_id ?? null,
          external_post_id: remote.externalPostId,
          linked_platform_post_id: matched ? matched.id : null,
          title: remote.title,
          caption: remote.caption,
          media_type: remote.mediaType,
          status: remote.status,
          published_url: remote.publishedUrl,
          thumbnail_url: remote.thumbnailUrl,
          duration_sec: remote.durationSec,
          published_at: remote.publishedAt,
          scheduled_at: remote.scheduledAt,
          views: remote.views,
          likes: remote.likes,
          comments: remote.comments,
          shares: remote.shares,
          raw_metadata: remote.rawMetadata ?? {},
          last_synced_at: syncedAt,
        });
      }

      if (upsertRows.length > 0) {
        const { error: upsertError } = await supabase
          .from('external_channel_posts')
          .upsert(upsertRows, {
            onConflict: 'user_id,platform,external_post_id',
          });

        if (upsertError) {
          throw new Error(
            `Failed to save synced channel posts: ${upsertError.message}`
          );
        }
      }

      await updateAccountSyncState(supabase, userId, targetPlatform, {
        lastSyncedAt: syncedAt,
        lastSyncError: null,
      });

      results.push({
        platform: targetPlatform,
        status: 'synced',
        fetchedCount: posts.length,
        matchedCount,
        externalCount,
        warnings,
        error: null,
      });
    } catch (error) {
      const sanitized = sanitizePlatformError(error);
      await updateAccountSyncState(supabase, userId, targetPlatform, {
        lastSyncError: sanitized,
      });
      results.push({
        platform: targetPlatform,
        status: 'error',
        fetchedCount: 0,
        matchedCount: 0,
        externalCount: 0,
        warnings: [],
        error: sanitized,
      });
    }
  }

  return { results, syncedAt };
}
