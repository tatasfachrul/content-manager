import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SOCIAL_PLATFORMS,
  type ContentItem,
  type PlatformPost,
  type PublishStatus,
  type SocialPlatform,
} from '@/types/content';
import {
  getAccountWithTokens,
  updateAccountStatus,
  upsertAccountTokens,
  type SocialAccountWithTokens,
} from '@/lib/accounts/store';
import { facebookPublisher } from './facebook';
import { instagramPublisher } from './instagram';
import { tiktokPublisher } from './tiktok';
import {
  buildCaptionWithHashtags,
  sanitizePlatformError,
  type ChannelPostItem,
  type ListChannelPostsContext,
  type ListChannelPostsResult,
  type OAuthTokenBundle,
  type PlatformPublisher,
  type PollContext,
  type PublishContext,
  type PublishPollResult,
  type PublishStartResult,
} from './types';
import { youtubePublisher } from './youtube';

export type {
  ChannelPostItem,
  ListChannelPostsContext,
  ListChannelPostsResult,
  OAuthTokenBundle,
  PlatformPublisher,
  PollContext,
  PublishContext,
  PublishPollResult,
  PublishStartResult,
};
export { buildCaptionWithHashtags, sanitizePlatformError };

const TOKEN_REFRESH_BUFFER_MS = 10 * 60 * 1000;
const POSTGRES_UNIQUE_VIOLATION = '23505';

const PUBLISHERS: Record<SocialPlatform, PlatformPublisher> = {
  instagram: instagramPublisher,
  youtube: youtubePublisher,
  facebook: facebookPublisher,
  tiktok: tiktokPublisher,
};

export interface PlatformReadiness {
  platform: SocialPlatform;
  configured: boolean;
  missingEnvVars: string[];
}

export interface RecordPublishLogInput {
  userId: string;
  platformPostId: string;
  executionId?: string | null;
  action: string;
  status: string;
  responseSummary?: Record<string, unknown> | null;
  errorMessage?: string | null;
}

export interface PublishPlatformPostParams {
  supabase: SupabaseClient;
  platformPostId: string;
  userId?: string;
  executionId?: string | null;
  incrementAttempts?: boolean;
}

export interface PollPlatformPostStatusParams {
  supabase: SupabaseClient;
  platformPostId: string;
  userId?: string;
  executionId?: string | null;
}

export interface PublishActionResult {
  ok: boolean;
  status: PublishStatus;
  platformPost: PlatformPost | null;
  error?: string;
  skipped?: boolean;
}

export interface PollProcessingPostsParams {
  supabase: SupabaseClient;
  executionId?: string | null;
  limit?: number;
}

export interface PollProcessingPostsSummary {
  checked: number;
  published: number;
  failed: number;
  stillProcessing: number;
  skipped: number;
}

export function getPublisher(platform: SocialPlatform): PlatformPublisher {
  return PUBLISHERS[platform];
}

export function listPublishers(): PlatformPublisher[] {
  return SOCIAL_PLATFORMS.map((platform) => PUBLISHERS[platform]);
}

export function getAllPlatformReadiness(): PlatformReadiness[] {
  return SOCIAL_PLATFORMS.map((platform) => {
    const publisher = PUBLISHERS[platform];
    return {
      platform,
      configured: publisher.isConfigured(),
      missingEnvVars: publisher.missingEnvVars(),
    };
  });
}

export async function ensureFreshAccount(
  supabase: SupabaseClient,
  account: SocialAccountWithTokens,
  publisher: PlatformPublisher
): Promise<SocialAccountWithTokens> {
  if (!account.token_expires_at) {
    return account;
  }

  const expiresAtMs = Date.parse(account.token_expires_at);
  if (Number.isNaN(expiresAtMs)) {
    return account;
  }

  const nowMs = Date.now();
  const isExpiringSoon = expiresAtMs <= nowMs + TOKEN_REFRESH_BUFFER_MS;
  if (!isExpiringSoon) {
    return account;
  }

  if (!account.refresh_token) {
    if (expiresAtMs <= nowMs) {
      try {
        await updateAccountStatus(
          supabase,
          account.user_id,
          account.platform,
          'expired'
        );
      } catch {
        // Ignore secondary status update failure before surfacing reconnect error.
      }
      throw new Error(
        `Your ${account.platform} OAuth token has expired. Reconnect the account in Settings.`
      );
    }
    return account;
  }

  try {
    const refreshed = await publisher.refreshToken(account.refresh_token);
    const nextRefreshToken =
      refreshed.refreshToken !== undefined
        ? refreshed.refreshToken
        : account.refresh_token;
    const nextExpiresAt =
      refreshed.expiresAt !== undefined
        ? refreshed.expiresAt
        : account.token_expires_at;
    const mergedMetadata = refreshed.metadata
      ? { ...account.metadata, ...refreshed.metadata }
      : account.metadata;

    const updatedPublic = await upsertAccountTokens(supabase, {
      userId: account.user_id,
      platform: account.platform,
      externalAccountId: refreshed.externalAccountId || account.external_account_id,
      accountName: refreshed.accountName ?? account.account_name,
      accountHandle: refreshed.accountHandle ?? account.account_handle,
      accessToken: refreshed.accessToken,
      refreshToken: nextRefreshToken,
      tokenExpiresAt: nextExpiresAt,
      scopes: refreshed.scopes ?? account.scopes,
      status: 'connected',
      metadata: mergedMetadata,
    });

    return {
      ...updatedPublic,
      access_token: refreshed.accessToken,
      refresh_token: nextRefreshToken,
    };
  } catch (error) {
    try {
      await updateAccountStatus(
        supabase,
        account.user_id,
        account.platform,
        'expired'
      );
    } catch {
      // Ignore secondary status update failure before surfacing reconnect error.
    }

    throw new Error(
      `Failed to refresh ${account.platform} access token. Reconnect the account in Settings. (${sanitizePlatformError(error)})`
    );
  }
}

export async function hasExecutionLog(
  supabase: SupabaseClient,
  executionId: string,
  platformPostId: string,
  action: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('publish_logs')
    .select('id')
    .eq('execution_id', executionId)
    .eq('platform_post_id', platformPostId)
    .eq('action', action)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to check publish log idempotency: ${sanitizePlatformError(error)}`
    );
  }

  return data !== null;
}

export async function recordPublishLog(
  supabase: SupabaseClient,
  input: RecordPublishLogInput
): Promise<void> {
  const { error } = await supabase.from('publish_logs').insert({
    user_id: input.userId,
    platform_post_id: input.platformPostId,
    execution_id: input.executionId ?? null,
    action: input.action,
    status: input.status,
    response_summary: input.responseSummary ?? null,
    error_message: input.errorMessage
      ? sanitizePlatformError(input.errorMessage)
      : null,
  });

  if (!error) {
    return;
  }

  if (error.code === POSTGRES_UNIQUE_VIOLATION) {
    return;
  }

  console.error(
    '[publishers] Failed to insert publish_logs entry:',
    sanitizePlatformError(error)
  );
}

async function loadPlatformPost(
  supabase: SupabaseClient,
  platformPostId: string,
  userId?: string
): Promise<PlatformPost | null> {
  let query = supabase
    .from('platform_posts')
    .select('*')
    .eq('id', platformPostId);

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new Error(
      `Failed to load platform post: ${sanitizePlatformError(error)}`
    );
  }

  return (data as PlatformPost | null) ?? null;
}

async function loadContentItem(
  supabase: SupabaseClient,
  contentItemId: string,
  userId: string
): Promise<ContentItem | null> {
  const { data, error } = await supabase
    .from('content_items')
    .select('*')
    .eq('id', contentItemId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to load content item: ${sanitizePlatformError(error)}`
    );
  }

  return (data as ContentItem | null) ?? null;
}

async function updatePlatformPostRow(
  supabase: SupabaseClient,
  platformPostId: string,
  userId: string,
  patch: Partial<
    Pick<
      PlatformPost,
      | 'status'
      | 'container_id'
      | 'platform_post_id'
      | 'published_url'
      | 'published_at'
      | 'error_message'
      | 'attempts'
    >
  >
): Promise<PlatformPost | null> {
  const { data, error } = await supabase
    .from('platform_posts')
    .update(patch)
    .eq('id', platformPostId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error(
      '[publishers] Failed to update platform_posts row:',
      sanitizePlatformError(error)
    );
    return null;
  }

  return (data as PlatformPost | null) ?? null;
}

export async function publishPlatformPost(
  params: PublishPlatformPostParams
): Promise<PublishActionResult> {
  const { supabase, platformPostId, userId, executionId } = params;
  const shouldIncrementAttempts = params.incrementAttempts !== false;

  const initialPost = await loadPlatformPost(supabase, platformPostId, userId);
  if (!initialPost) {
    return {
      ok: false,
      status: 'failed',
      platformPost: null,
      error: 'Platform post not found.',
    };
  }

  if (executionId) {
    const alreadyProcessed = await hasExecutionLog(
      supabase,
      executionId,
      initialPost.id,
      'start_publish'
    );
    if (alreadyProcessed) {
      return {
        ok: true,
        status: initialPost.status,
        platformPost: initialPost,
        skipped: true,
      };
    }
  }

  let currentPost: PlatformPost = initialPost;
  let attemptsIncremented = false;

  const failStartPublish = async (
    rawError: unknown,
    responseSummary?: Record<string, unknown> | null
  ): Promise<PublishActionResult> => {
    const sanitized = sanitizePlatformError(rawError);
    const patch: Parameters<typeof updatePlatformPostRow>[3] = {
      status: 'failed',
      error_message: sanitized,
    };

    if (shouldIncrementAttempts && !attemptsIncremented) {
      patch.attempts = currentPost.attempts + 1;
      attemptsIncremented = true;
    }

    const updated = await updatePlatformPostRow(
      supabase,
      currentPost.id,
      currentPost.user_id,
      patch
    );
    if (updated) {
      currentPost = updated;
    }

    await recordPublishLog(supabase, {
      userId: currentPost.user_id,
      platformPostId: currentPost.id,
      executionId,
      action: 'start_publish',
      status: 'failed',
      responseSummary: responseSummary ?? null,
      errorMessage: sanitized,
    });

    return {
      ok: false,
      status: 'failed',
      platformPost: currentPost,
      error: sanitized,
    };
  };

  try {
    const contentItem = await loadContentItem(
      supabase,
      currentPost.content_item_id,
      currentPost.user_id
    );
    if (!contentItem) {
      return await failStartPublish('Parent content item not found.');
    }

    const publisher = getPublisher(currentPost.platform);
    if (!publisher.isConfigured()) {
      const missing = publisher.missingEnvVars();
      return await failStartPublish(
        `Platform ${currentPost.platform} is not configured. Missing environment variables: ${missing.join(', ')}.`
      );
    }

    if (!contentItem.video_key) {
      return await failStartPublish(
        'No video file is attached to this content item. Upload a video before publishing.'
      );
    }

    const account = await getAccountWithTokens(
      supabase,
      currentPost.user_id,
      currentPost.platform
    );
    if (!account || account.status !== 'connected' || !account.access_token) {
      const reason =
        account?.status === 'expired'
          ? `Your ${currentPost.platform} account token has expired. Reconnect it in Settings.`
          : `No connected ${currentPost.platform} account found. Connect it in Settings before publishing.`;
      return await failStartPublish(reason);
    }

    const freshAccount = await ensureFreshAccount(supabase, account, publisher);

    if (currentPost.status !== 'queued' || (shouldIncrementAttempts && !attemptsIncremented)) {
      const queuePatch: Parameters<typeof updatePlatformPostRow>[3] = {
        status: 'queued',
        error_message: null,
      };
      if (shouldIncrementAttempts && !attemptsIncremented) {
        queuePatch.attempts = currentPost.attempts + 1;
        attemptsIncremented = true;
      }

      const queuedPost = await updatePlatformPostRow(
        supabase,
        currentPost.id,
        currentPost.user_id,
        queuePatch
      );
      if (queuedPost) {
        currentPost = queuedPost;
      }
    }

    const startResult = await publisher.startPublish({
      contentItem,
      platformPost: currentPost,
      account: freshAccount,
    });

    if (startResult.status === 'processing') {
      const updated = await updatePlatformPostRow(
        supabase,
        currentPost.id,
        currentPost.user_id,
        {
          status: 'processing',
          container_id: startResult.containerId,
          error_message: null,
        }
      );
      if (updated) {
        currentPost = updated;
      }

      await recordPublishLog(supabase, {
        userId: currentPost.user_id,
        platformPostId: currentPost.id,
        executionId,
        action: 'start_publish',
        status: 'processing',
        responseSummary: startResult.responseSummary ?? {
          containerId: startResult.containerId,
        },
      });

      return {
        ok: true,
        status: 'processing',
        platformPost: currentPost,
      };
    }

    const publishedAt = new Date().toISOString();
    const updated = await updatePlatformPostRow(
      supabase,
      currentPost.id,
      currentPost.user_id,
      {
        status: 'published',
        platform_post_id: startResult.platformPostId,
        published_url: startResult.publishedUrl,
        published_at: publishedAt,
        error_message: null,
      }
    );
    if (updated) {
      currentPost = updated;
    }

    await recordPublishLog(supabase, {
      userId: currentPost.user_id,
      platformPostId: currentPost.id,
      executionId,
      action: 'start_publish',
      status: 'published',
      responseSummary: startResult.responseSummary ?? {
        platformPostId: startResult.platformPostId,
        publishedUrl: startResult.publishedUrl,
      },
    });

    return {
      ok: true,
      status: 'published',
      platformPost: currentPost,
    };
  } catch (error) {
    return await failStartPublish(error);
  }
}

export async function pollPlatformPostStatus(
  params: PollPlatformPostStatusParams
): Promise<PublishActionResult> {
  const { supabase, platformPostId, userId, executionId } = params;

  const initialPost = await loadPlatformPost(supabase, platformPostId, userId);
  if (!initialPost) {
    return {
      ok: false,
      status: 'failed',
      platformPost: null,
      error: 'Platform post not found.',
    };
  }

  if (executionId) {
    const alreadyPolled = await hasExecutionLog(
      supabase,
      executionId,
      initialPost.id,
      'poll_status'
    );
    if (alreadyPolled) {
      return {
        ok: true,
        status: initialPost.status,
        platformPost: initialPost,
        skipped: true,
      };
    }
  }

  if (initialPost.status === 'published') {
    return {
      ok: true,
      status: 'published',
      platformPost: initialPost,
      skipped: true,
    };
  }

  let currentPost: PlatformPost = initialPost;

  const failPoll = async (
    rawError: unknown,
    responseSummary?: Record<string, unknown> | null
  ): Promise<PublishActionResult> => {
    const sanitized = sanitizePlatformError(rawError);
    const updated = await updatePlatformPostRow(
      supabase,
      currentPost.id,
      currentPost.user_id,
      {
        status: 'failed',
        error_message: sanitized,
      }
    );
    if (updated) {
      currentPost = updated;
    }

    await recordPublishLog(supabase, {
      userId: currentPost.user_id,
      platformPostId: currentPost.id,
      executionId,
      action: 'poll_status',
      status: 'failed',
      responseSummary: responseSummary ?? null,
      errorMessage: sanitized,
    });

    return {
      ok: false,
      status: 'failed',
      platformPost: currentPost,
      error: sanitized,
    };
  };

  try {
    if (!currentPost.container_id) {
      return await failPoll('Missing container ID for status polling.');
    }

    const contentItem = await loadContentItem(
      supabase,
      currentPost.content_item_id,
      currentPost.user_id
    );
    if (!contentItem) {
      return await failPoll('Parent content item not found.');
    }

    const publisher = getPublisher(currentPost.platform);
    if (!publisher.isConfigured()) {
      const missing = publisher.missingEnvVars();
      return await failPoll(
        `Platform ${currentPost.platform} is not configured. Missing environment variables: ${missing.join(', ')}.`
      );
    }

    const account = await getAccountWithTokens(
      supabase,
      currentPost.user_id,
      currentPost.platform
    );
    if (!account || account.status !== 'connected' || !account.access_token) {
      const reason =
        account?.status === 'expired'
          ? `Your ${currentPost.platform} account token has expired. Reconnect it in Settings.`
          : `No connected ${currentPost.platform} account found. Connect it in Settings.`;
      return await failPoll(reason);
    }

    const freshAccount = await ensureFreshAccount(supabase, account, publisher);

    const pollResult = await publisher.pollStatus({
      contentItem,
      platformPost: currentPost,
      account: freshAccount,
      containerId: currentPost.container_id,
    });

    if (pollResult.status === 'published') {
      const publishedAt = new Date().toISOString();
      const updated = await updatePlatformPostRow(
        supabase,
        currentPost.id,
        currentPost.user_id,
        {
          status: 'published',
          published_at: publishedAt,
          platform_post_id:
            pollResult.platformPostId ?? currentPost.platform_post_id,
          published_url: pollResult.publishedUrl ?? currentPost.published_url,
          error_message: null,
        }
      );
      if (updated) {
        currentPost = updated;
      }

      await recordPublishLog(supabase, {
        userId: currentPost.user_id,
        platformPostId: currentPost.id,
        executionId,
        action: 'poll_status',
        status: 'published',
        responseSummary: pollResult.responseSummary ?? null,
      });

      return {
        ok: true,
        status: 'published',
        platformPost: currentPost,
      };
    }

    if (pollResult.status === 'failed') {
      return await failPoll(
        pollResult.errorMessage,
        pollResult.responseSummary ?? null
      );
    }

    await recordPublishLog(supabase, {
      userId: currentPost.user_id,
      platformPostId: currentPost.id,
      executionId,
      action: 'poll_status',
      status: 'processing',
      responseSummary: pollResult.responseSummary ?? null,
    });

    return {
      ok: true,
      status: 'processing',
      platformPost: currentPost,
    };
  } catch (error) {
    return await failPoll(error);
  }
}

export async function pollProcessingPosts(
  params: PollProcessingPostsParams
): Promise<PollProcessingPostsSummary> {
  const { supabase, executionId } = params;
  const effectiveLimit = Math.max(1, Math.min(params.limit ?? 20, 100));

  const { data, error } = await supabase
    .from('platform_posts')
    .select('id')
    .eq('status', 'processing')
    .order('updated_at', { ascending: true })
    .limit(effectiveLimit);

  if (error) {
    throw new Error(
      `Failed to query processing platform posts: ${sanitizePlatformError(error)}`
    );
  }

  const rows = (data ?? []) as Array<{ id: string }>;
  const summary: PollProcessingPostsSummary = {
    checked: 0,
    published: 0,
    failed: 0,
    stillProcessing: 0,
    skipped: 0,
  };

  for (const row of rows) {
    summary.checked += 1;
    try {
      const result = await pollPlatformPostStatus({
        supabase,
        platformPostId: row.id,
        executionId,
      });

      if (result.skipped) {
        summary.skipped += 1;
      } else if (result.status === 'published') {
        summary.published += 1;
      } else if (result.status === 'failed') {
        summary.failed += 1;
      } else {
        summary.stillProcessing += 1;
      }
    } catch (err) {
      summary.failed += 1;
      console.error(
        '[publishers] Unexpected error polling platform post:',
        row.id,
        sanitizePlatformError(err)
      );
    }
  }

  return summary;
}
