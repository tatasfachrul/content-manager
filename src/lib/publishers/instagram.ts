import 'server-only';

import { getPlatformEnv, getPlatformEnvStatus } from '@/lib/env';
import { createPresignedViewUrl } from '@/lib/r2/client';
import type { InstagramOptions } from '@/types/content';
import type {
  ChannelPostItem,
  ListChannelPostsContext,
  ListChannelPostsResult,
  OAuthTokenBundle,
  PlatformPublisher,
  PollContext,
  PublishContext,
  PublishPollResult,
  PublishStartResult,
} from './types';

const GRAPH_API_BASE = 'https://graph.facebook.com/v22.0';
const OAUTH_DIALOG_URL = 'https://www.facebook.com/v22.0/dialog/oauth';
const PRESIGNED_VIDEO_EXPIRES_SECONDS = 3600;
const DEFAULT_LONG_LIVED_TOKEN_DAYS = 60;

function getInstagramScopes(): string[] {
  const scopes = [
    'instagram_basic',
    'instagram_content_publish',
    'pages_show_list',
    'pages_read_engagement',
  ];
  if (process.env.META_ENABLE_IG_INSIGHTS === 'true') {
    scopes.push('instagram_manage_insights');
  }
  return scopes;
}

const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80001, 80004, 80007]);

interface MetaGraphErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    error_user_title?: string;
    error_user_msg?: string;
    fbtrace_id?: string;
  };
}

interface MetaTokenResponse extends MetaGraphErrorPayload {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

interface MetaInstagramBusinessAccount {
  id?: string;
  username?: string;
  name?: string;
}

interface MetaPageAccount {
  id?: string;
  name?: string;
  instagram_business_account?: MetaInstagramBusinessAccount;
}

interface MetaAccountsResponse extends MetaGraphErrorPayload {
  data?: MetaPageAccount[];
}

interface MetaCreateContainerResponse extends MetaGraphErrorPayload {
  id?: string;
}

interface MetaContainerStatusResponse extends MetaGraphErrorPayload {
  id?: string;
  status_code?: string;
  status?: string;
}

interface MetaMediaPublishResponse extends MetaGraphErrorPayload {
  id?: string;
}

interface MetaMediaPermalinkResponse extends MetaGraphErrorPayload {
  id?: string;
  permalink?: string;
}

interface MetaIgMediaItem {
  id?: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  thumbnail_url?: string;
  media_url?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
}

interface MetaIgMediaListResponse extends MetaGraphErrorPayload {
  data?: MetaIgMediaItem[];
}

interface MetaIgInsightItem {
  name?: string;
  values?: Array<{ value?: number }>;
}

interface MetaIgInsightsResponse extends MetaGraphErrorPayload {
  data?: MetaIgInsightItem[];
}

function mapInstagramMediaType(
  mediaType?: string,
  productType?: string
): string {
  const normalizedProduct = productType?.trim().toUpperCase();
  if (normalizedProduct === 'REELS') return 'reel';
  const normalizedType = mediaType?.trim().toUpperCase();
  if (normalizedType === 'VIDEO') return 'video';
  if (normalizedType === 'CAROUSEL_ALBUM') return 'carousel';
  if (normalizedType === 'IMAGE') return 'image';
  return 'reel';
}

function toNonNegativeCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.floor(value);
}

function sanitizeText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/OAuth\s+[A-Za-z0-9\-._~+/]+=*/gi, 'OAuth [REDACTED]')
    .replace(
      /([?&](?:access_token|fb_exchange_token|client_secret|X-Amz-Signature|X-Amz-Credential)=)[^&\s]+/gi,
      '$1[REDACTED]'
    )
    .slice(0, 800);
}

function formatMetaError(
  status: number,
  payload: MetaGraphErrorPayload | null,
  fallbackContext: string
): string {
  const err = payload?.error;
  const code = typeof err?.code === 'number' ? err.code : undefined;
  const subcode =
    typeof err?.error_subcode === 'number' ? err.error_subcode : undefined;
  const traceId =
    typeof err?.fbtrace_id === 'string' && err.fbtrace_id.trim().length > 0
      ? err.fbtrace_id.trim()
      : undefined;

  const detail =
    (typeof err?.error_user_msg === 'string' && err.error_user_msg.trim()) ||
    (typeof err?.message === 'string' && err.message.trim()) ||
    `${fallbackContext} (HTTP ${status})`;

  const metaParts: string[] = [];
  if (code !== undefined) metaParts.push(`code=${code}`);
  if (subcode !== undefined) metaParts.push(`subcode=${subcode}`);
  if (traceId) metaParts.push(`trace=${traceId}`);
  const suffix = metaParts.length > 0 ? ` [${metaParts.join(', ')}]` : '';

  if (status === 429 || (code !== undefined && META_RATE_LIMIT_CODES.has(code))) {
    return sanitizeText(
      `Instagram API rate limit exceeded. Wait a few minutes before retrying: ${detail}${suffix}`
    );
  }

  if (status === 401 || code === 190) {
    return sanitizeText(
      `Instagram access token is invalid or expired. Reconnect Instagram in Settings: ${detail}${suffix}`
    );
  }

  return sanitizeText(`Instagram API error: ${detail}${suffix}`);
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function computeExpiresAt(expiresInSeconds: unknown): string {
  const seconds =
    typeof expiresInSeconds === 'number' &&
    Number.isFinite(expiresInSeconds) &&
    expiresInSeconds > 0
      ? expiresInSeconds
      : DEFAULT_LONG_LIVED_TOKEN_DAYS * 24 * 60 * 60;
  return new Date(Date.now() + seconds * 1000).toISOString();
}

function formatCaption(caption: string | null, hashtags: string[]): string {
  const base = caption?.trim() ?? '';
  const seen = new Set<string>();
  const normalizedTags: string[] = [];

  for (const rawTag of hashtags) {
    const cleaned = rawTag.trim().replace(/^#+/, '');
    if (cleaned.length === 0) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);

    const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const alreadyInCaption = new RegExp(`(?:^|\\s)#${escaped}(?=\\s|$)`, 'i').test(
      base
    );
    if (!alreadyInCaption) {
      normalizedTags.push(`#${cleaned}`);
    }
  }

  if (normalizedTags.length === 0) {
    return base;
  }

  const tagLine = normalizedTags.join(' ');
  return base.length > 0 ? `${base}\n\n${tagLine}` : tagLine;
}

async function exchangeForLongLivedToken(
  token: string,
  clientId: string,
  clientSecret: string
): Promise<{ accessToken: string; expiresAt: string }> {
  const url = new URL(`${GRAPH_API_BASE}/oauth/access_token`);
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('client_secret', clientSecret);
  url.searchParams.set('fb_exchange_token', token);

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const payload = await parseJsonSafe<MetaTokenResponse>(response);

  if (!response.ok || payload?.error || !payload?.access_token) {
    throw new Error(
      formatMetaError(
        response.status,
        payload,
        'Failed to exchange token for long-lived Instagram token'
      )
    );
  }

  return {
    accessToken: payload.access_token,
    expiresAt: computeExpiresAt(payload.expires_in),
  };
}

async function fetchLinkedInstagramAccount(accessToken: string): Promise<{
  igUserId: string;
  accountName: string | null;
  accountHandle: string | null;
  pageId: string;
  pageName: string | null;
}> {
  const url = new URL(`${GRAPH_API_BASE}/me/accounts`);
  url.searchParams.set(
    'fields',
    'id,name,instagram_business_account{id,username,name}'
  );
  url.searchParams.set('limit', '100');

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const payload = await parseJsonSafe<MetaAccountsResponse>(response);

  if (!response.ok || payload?.error) {
    throw new Error(
      formatMetaError(
        response.status,
        payload,
        'Failed to fetch linked Facebook Pages for Instagram'
      )
    );
  }

  const pages = Array.isArray(payload?.data) ? payload.data : [];
  const linkedPage = pages.find(
    (page) =>
      typeof page.id === 'string' &&
      page.id.trim().length > 0 &&
      typeof page.instagram_business_account?.id === 'string' &&
      page.instagram_business_account.id.trim().length > 0
  );

  const igAccount = linkedPage?.instagram_business_account;
  const igAccountId = igAccount?.id?.trim();
  const pageId = linkedPage?.id?.trim();

  if (!pageId || !igAccount || !igAccountId) {
    throw new Error(
      'No Instagram Business or Creator account linked to a Facebook Page was found. Instagram Reels publishing requires an Instagram Business or Creator account linked to a Facebook Page you manage.'
    );
  }

  const pageName = linkedPage.name?.trim() || null;
  const igName = igAccount.name?.trim() || null;
  const igUsername = igAccount.username?.trim().replace(/^@+/, '') || null;

  return {
    igUserId: igAccountId,
    accountName: igName ?? pageName,
    accountHandle: igUsername ? `@${igUsername}` : null,
    pageId,
    pageName,
  };
}

function parseInstagramOptions(raw: unknown): InstagramOptions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  return raw as InstagramOptions;
}

export const instagramPublisher: PlatformPublisher = {
  platform: 'instagram',
  usesPkce: false,

  isConfigured(): boolean {
    return getPlatformEnvStatus('instagram').configured;
  },

  missingEnvVars(): string[] {
    return getPlatformEnvStatus('instagram').missingEnvVars;
  },

  getAuthUrl(params: {
    state: string;
    codeChallenge?: string;
    redirectUri: string;
  }): string {
    const { clientId } = getPlatformEnv('instagram');
    const url = new URL(OAUTH_DIALOG_URL);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', params.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', getInstagramScopes().join(','));
    url.searchParams.set('state', params.state);
    return url.toString();
  },

  async exchangeCode(params: {
    code: string;
    codeVerifier?: string;
    redirectUri: string;
  }): Promise<OAuthTokenBundle> {
    const { clientId, clientSecret } = getPlatformEnv('instagram');

    const tokenUrl = new URL(`${GRAPH_API_BASE}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', clientId);
    tokenUrl.searchParams.set('client_secret', clientSecret);
    tokenUrl.searchParams.set('redirect_uri', params.redirectUri);
    tokenUrl.searchParams.set('code', params.code);

    const shortResponse = await fetch(tokenUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const shortPayload = await parseJsonSafe<MetaTokenResponse>(shortResponse);

    if (!shortResponse.ok || shortPayload?.error || !shortPayload?.access_token) {
      throw new Error(
        formatMetaError(
          shortResponse.status,
          shortPayload,
          'Failed to exchange Instagram OAuth authorization code'
        )
      );
    }

    const longLived = await exchangeForLongLivedToken(
      shortPayload.access_token,
      clientId,
      clientSecret
    );

    const linked = await fetchLinkedInstagramAccount(longLived.accessToken);

    return {
      accessToken: longLived.accessToken,
      refreshToken: longLived.accessToken,
      expiresAt: longLived.expiresAt,
      scopes: getInstagramScopes(),
      externalAccountId: linked.igUserId,
      accountName: linked.accountName,
      accountHandle: linked.accountHandle,
      metadata: {
        pageId: linked.pageId,
        pageName: linked.pageName,
      },
    };
  },

  async refreshToken(refreshToken: string): Promise<OAuthTokenBundle> {
    if (!refreshToken || refreshToken.trim().length === 0) {
      throw new Error(
        'Missing Instagram refresh token. Reconnect Instagram in Settings.'
      );
    }

    const { clientId, clientSecret } = getPlatformEnv('instagram');
    const longLived = await exchangeForLongLivedToken(
      refreshToken.trim(),
      clientId,
      clientSecret
    );
    const linked = await fetchLinkedInstagramAccount(longLived.accessToken);

    return {
      accessToken: longLived.accessToken,
      refreshToken: longLived.accessToken,
      expiresAt: longLived.expiresAt,
      scopes: getInstagramScopes(),
      externalAccountId: linked.igUserId,
      accountName: linked.accountName,
      accountHandle: linked.accountHandle,
      metadata: {
        pageId: linked.pageId,
        pageName: linked.pageName,
      },
    };
  },

  async startPublish(ctx: PublishContext): Promise<PublishStartResult> {
    const igUserId = ctx.account.external_account_id?.trim();
    const accessToken = ctx.account.access_token?.trim();
    const videoKey = ctx.contentItem.video_key?.trim();

    if (!igUserId) {
      throw new Error(
        'Connected Instagram account is missing its external account ID. Reconnect Instagram in Settings.'
      );
    }
    if (!accessToken) {
      throw new Error(
        'Connected Instagram account is missing an access token. Reconnect Instagram in Settings.'
      );
    }
    if (!videoKey) {
      throw new Error(
        'A video must be uploaded before publishing to Instagram Reels.'
      );
    }

    const videoUrl = await createPresignedViewUrl({
      key: videoKey,
      expiresInSeconds: PRESIGNED_VIDEO_EXPIRES_SECONDS,
    });

    const caption = formatCaption(
      ctx.platformPost.caption,
      Array.isArray(ctx.platformPost.hashtags) ? ctx.platformPost.hashtags : []
    );
    const options = parseInstagramOptions(ctx.platformPost.platform_options);
    const shareToFeed =
      typeof options.shareToFeed === 'boolean' ? options.shareToFeed : true;

    const payloadBody: Record<string, unknown> = {
      media_type: 'REELS',
      video_url: videoUrl,
      share_to_feed: shareToFeed,
    };

    if (caption.length > 0) {
      payloadBody.caption = caption;
    }

    if (
      typeof options.thumbOffsetMs === 'number' &&
      Number.isFinite(options.thumbOffsetMs) &&
      options.thumbOffsetMs >= 0
    ) {
      payloadBody.thumb_offset = Math.floor(options.thumbOffsetMs);
    }

    if (
      typeof options.locationId === 'string' &&
      options.locationId.trim().length > 0
    ) {
      payloadBody.location_id = options.locationId.trim();
    }

    if (Array.isArray(options.collaborators)) {
      const cleanedCollaborators = options.collaborators
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => entry.trim().replace(/^@+/, ''))
        .filter((entry) => entry.length > 0);
      if (cleanedCollaborators.length > 0) {
        payloadBody.collaborators = cleanedCollaborators;
      }
    }

    const response = await fetch(
      `${GRAPH_API_BASE}/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payloadBody),
      }
    );
    const data = await parseJsonSafe<MetaCreateContainerResponse>(response);

    if (!response.ok || data?.error || !data?.id) {
      throw new Error(
        formatMetaError(
          response.status,
          data,
          'Failed to create Instagram Reels media container'
        )
      );
    }

    return {
      status: 'processing',
      containerId: data.id,
      responseSummary: {
        containerId: data.id,
      },
    };
  },

  async pollStatus(ctx: PollContext): Promise<PublishPollResult> {
    const igUserId = ctx.account.external_account_id?.trim();
    const accessToken = ctx.account.access_token?.trim();
    const containerId = ctx.containerId?.trim();

    if (!igUserId || !accessToken) {
      throw new Error(
        'Connected Instagram account credentials are incomplete. Reconnect Instagram in Settings.'
      );
    }
    if (!containerId) {
      return {
        status: 'failed',
        errorMessage: 'Missing Instagram container ID for status check.',
      };
    }

    const statusUrl = new URL(
      `${GRAPH_API_BASE}/${encodeURIComponent(containerId)}`
    );
    statusUrl.searchParams.set('fields', 'status_code,status');

    const statusResponse = await fetch(statusUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const statusData =
      await parseJsonSafe<MetaContainerStatusResponse>(statusResponse);

    if (!statusResponse.ok || statusData?.error) {
      throw new Error(
        formatMetaError(
          statusResponse.status,
          statusData,
          'Failed to poll Instagram container status'
        )
      );
    }

    const statusCode =
      typeof statusData?.status_code === 'string'
        ? statusData.status_code.trim().toUpperCase()
        : '';

    if (statusCode === 'FINISHED') {
      const publishResponse = await fetch(
        `${GRAPH_API_BASE}/${encodeURIComponent(igUserId)}/media_publish`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ creation_id: containerId }),
        }
      );
      const publishData =
        await parseJsonSafe<MetaMediaPublishResponse>(publishResponse);

      if (!publishResponse.ok || publishData?.error || !publishData?.id) {
        throw new Error(
          formatMetaError(
            publishResponse.status,
            publishData,
            'Failed to publish finished Instagram Reels container'
          )
        );
      }

      const publishedId = publishData.id;
      let permalink: string | null = null;

      try {
        const permalinkUrl = new URL(
          `${GRAPH_API_BASE}/${encodeURIComponent(publishedId)}`
        );
        permalinkUrl.searchParams.set('fields', 'permalink');

        const permalinkResponse = await fetch(permalinkUrl.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const permalinkData =
          await parseJsonSafe<MetaMediaPermalinkResponse>(permalinkResponse);

        if (
          permalinkResponse.ok &&
          !permalinkData?.error &&
          typeof permalinkData?.permalink === 'string' &&
          permalinkData.permalink.trim().length > 0
        ) {
          permalink = permalinkData.permalink.trim();
        }
      } catch {
        // Best-effort permalink lookup; keep successful publish result.
      }

      return {
        status: 'published',
        platformPostId: publishedId,
        publishedUrl: permalink,
        responseSummary: {
          statusCode: 'FINISHED',
          mediaId: publishedId,
        },
      };
    }

    if (statusCode === 'PUBLISHED') {
      return {
        status: 'published',
        platformPostId: ctx.platformPost.platform_post_id ?? containerId,
        publishedUrl: ctx.platformPost.published_url ?? null,
        responseSummary: {
          statusCode: 'PUBLISHED',
        },
      };
    }

    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      const rawError =
        typeof statusData?.status === 'string' &&
        statusData.status.trim().length > 0
          ? statusData.status.trim()
          : statusCode === 'EXPIRED'
            ? 'Instagram media container expired before publishing.'
            : 'Instagram media container failed processing.';

      return {
        status: 'failed',
        errorMessage: sanitizeText(rawError),
        responseSummary: {
          statusCode,
        },
      };
    }

    return {
      status: 'processing',
      responseSummary: {
        statusCode: statusCode || 'IN_PROGRESS',
      },
    };
  },

  async listChannelPosts(
    ctx: ListChannelPostsContext
  ): Promise<ListChannelPostsResult> {
    const igUserId = ctx.account.external_account_id?.trim();
    const accessToken = ctx.account.access_token?.trim();

    if (!igUserId || !accessToken) {
      throw new Error(
        'Connected Instagram account credentials are incomplete. Reconnect Instagram in Settings.'
      );
    }

    const limit = Math.max(1, Math.min(ctx.maxResults ?? 50, 50));
    const mediaUrl = new URL(
      `${GRAPH_API_BASE}/${encodeURIComponent(igUserId)}/media`
    );
    mediaUrl.searchParams.set(
      'fields',
      'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count'
    );
    mediaUrl.searchParams.set('limit', String(limit));

    const response = await fetch(mediaUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const payload = await parseJsonSafe<MetaIgMediaListResponse>(response);

    if (!response.ok || payload?.error) {
      throw new Error(
        formatMetaError(
          response.status,
          payload,
          'Failed to list Instagram channel media'
        )
      );
    }

    const items = Array.isArray(payload?.data) ? payload.data : [];
    const hasInsightsScope =
      Array.isArray(ctx.account.scopes) &&
      ctx.account.scopes.includes('instagram_manage_insights');
    const warnings: string[] = [];

    if (!hasInsightsScope) {
      warnings.push(
        'Instagram views and shares require instagram_manage_insights. Set META_ENABLE_IG_INSIGHTS=true and reconnect Instagram in Connections.'
      );
    }

    const insightsById = new Map<
      string,
      { views: number | null; shares: number | null }
    >();

    if (hasInsightsScope && items.length > 0) {
      const targetItems = items
        .map((item) => item.id?.trim())
        .filter((id): id is string => Boolean(id))
        .slice(0, 25);

      const BATCH_SIZE = 5;
      for (let idx = 0; idx < targetItems.length; idx += BATCH_SIZE) {
        const batch = targetItems.slice(idx, idx + BATCH_SIZE);
        await Promise.all(
          batch.map(async (mediaId) => {
            try {
              const insightUrl = new URL(
                `${GRAPH_API_BASE}/${encodeURIComponent(mediaId)}/insights`
              );
              insightUrl.searchParams.set('metric', 'views,shares');

              const insightResp = await fetch(insightUrl.toString(), {
                method: 'GET',
                headers: {
                  Accept: 'application/json',
                  Authorization: `Bearer ${accessToken}`,
                },
              });
              const insightData =
                await parseJsonSafe<MetaIgInsightsResponse>(insightResp);
              if (!insightResp.ok || insightData?.error) {
                return;
              }
              let views: number | null = null;
              let shares: number | null = null;
              for (const metric of insightData?.data ?? []) {
                const val = toNonNegativeCount(metric.values?.[0]?.value);
                if (metric.name === 'views') views = val;
                if (metric.name === 'shares') shares = val;
              }
              insightsById.set(mediaId, { views, shares });
            } catch {
              // Best-effort insights fetch per media item.
            }
          })
        );
      }
    }

    const posts: ChannelPostItem[] = [];
    for (const item of items) {
      const id = item.id?.trim();
      if (!id) continue;

      const caption = item.caption?.trim() || null;
      const firstLine = caption
        ? caption.split(/\r?\n/)[0]?.trim().slice(0, 120) || null
        : null;
      const insights = insightsById.get(id);

      posts.push({
        externalPostId: id,
        title: firstLine,
        caption,
        mediaType: mapInstagramMediaType(
          item.media_type,
          item.media_product_type
        ),
        status: 'published',
        publishedUrl: item.permalink?.trim() || null,
        thumbnailUrl:
          item.thumbnail_url?.trim() ||
          (item.media_type === 'IMAGE' ? item.media_url?.trim() || null : null),
        durationSec: null,
        publishedAt: item.timestamp?.trim() || null,
        scheduledAt: null,
        views: insights?.views ?? null,
        likes: toNonNegativeCount(item.like_count),
        comments: toNonNegativeCount(item.comments_count),
        shares: insights?.shares ?? null,
        rawMetadata: {
          mediaType: item.media_type ?? null,
          mediaProductType: item.media_product_type ?? null,
        },
      });
    }

    return { posts, warnings };
  },
};
