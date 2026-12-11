import 'server-only';

import { getPlatformEnv, getPlatformEnvStatus } from '@/lib/env';
import { createPresignedViewUrl } from '@/lib/r2/client';
import type { FacebookOptions } from '@/types/content';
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

const FACEBOOK_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
] as const;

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
  debug_info?: {
    message?: string;
    type?: string;
    retriable?: boolean;
  };
}

interface MetaTokenResponse extends MetaGraphErrorPayload {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

interface MetaPageAccount {
  id?: string;
  name?: string;
  username?: string;
  access_token?: string;
}

interface MetaPagesResponse extends MetaGraphErrorPayload {
  data?: MetaPageAccount[];
}

interface FacebookReelStartResponse extends MetaGraphErrorPayload {
  video_id?: string;
  upload_url?: string;
}

interface FacebookReelUploadResponse extends MetaGraphErrorPayload {
  success?: boolean;
  message?: string;
}

interface FacebookReelFinishResponse extends MetaGraphErrorPayload {
  success?: boolean;
  post_id?: string;
  message?: string;
}

interface FacebookPhaseError {
  code?: number;
  message?: string;
}

interface FacebookPhaseStatus {
  status?: string;
  publish_status?: string;
  errors?: FacebookPhaseError[];
}

interface FacebookReelStatusResponse extends MetaGraphErrorPayload {
  id?: string;
  permalink_url?: string;
  status?: {
    video_status?: string;
    uploading_phase?: FacebookPhaseStatus;
    processing_phase?: FacebookPhaseStatus;
    publishing_phase?: FacebookPhaseStatus;
  };
}

interface FacebookVideoItem {
  id?: string;
  title?: string;
  description?: string;
  permalink_url?: string;
  created_time?: string;
  length?: number;
  views?: number;
  scheduled_publish_time?: number | string;
  likes?: {
    summary?: {
      total_count?: number;
    };
  };
  comments?: {
    summary?: {
      total_count?: number;
    };
  };
  thumbnails?: {
    data?: Array<{ uri?: string }>;
  };
  status?: {
    video_status?: string;
  };
}

interface FacebookVideosListResponse extends MetaGraphErrorPayload {
  data?: FacebookVideoItem[];
}

function toNonNegativeCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.floor(value);
}

function parseScheduledTimeIso(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return new Date(raw * 1000).toISOString();
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return new Date(asNum * 1000).toISOString();
    }
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return null;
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
    (typeof payload?.debug_info?.message === 'string' &&
      payload.debug_info.message.trim()) ||
    `${fallbackContext} (HTTP ${status})`;

  const metaParts: string[] = [];
  if (code !== undefined) metaParts.push(`code=${code}`);
  if (subcode !== undefined) metaParts.push(`subcode=${subcode}`);
  if (traceId) metaParts.push(`trace=${traceId}`);
  const suffix = metaParts.length > 0 ? ` [${metaParts.join(', ')}]` : '';

  if (status === 429 || (code !== undefined && META_RATE_LIMIT_CODES.has(code))) {
    return sanitizeText(
      `Facebook API rate limit exceeded. Wait a few minutes before retrying: ${detail}${suffix}`
    );
  }

  if (status === 401 || code === 190) {
    return sanitizeText(
      `Facebook access token is invalid or expired. Reconnect Facebook in Settings: ${detail}${suffix}`
    );
  }

  return sanitizeText(`Facebook API error: ${detail}${suffix}`);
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

function normalizeFbUrl(
  permalinkUrl: string | undefined,
  videoId: string
): string {
  const trimmed = permalinkUrl?.trim();
  if (trimmed && trimmed.length > 0) {
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith('/')) {
      return `https://www.facebook.com${trimmed}`;
    }
    return `https://www.facebook.com/${trimmed}`;
  }

  return `https://www.facebook.com/reel/${encodeURIComponent(videoId)}`;
}

async function exchangeForLongLivedUserToken(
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
        'Failed to exchange token for long-lived Facebook user token'
      )
    );
  }

  return {
    accessToken: payload.access_token,
    expiresAt: computeExpiresAt(payload.expires_in),
  };
}

async function fetchManagedFacebookPage(userAccessToken: string): Promise<{
  pageId: string;
  pageName: string | null;
  pageHandle: string | null;
  pageAccessToken: string;
}> {
  const url = new URL(`${GRAPH_API_BASE}/me/accounts`);
  url.searchParams.set('fields', 'id,name,username,access_token');
  url.searchParams.set('limit', '100');

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${userAccessToken}`,
    },
  });
  const payload = await parseJsonSafe<MetaPagesResponse>(response);

  if (!response.ok || payload?.error) {
    throw new Error(
      formatMetaError(
        response.status,
        payload,
        'Failed to fetch managed Facebook Pages'
      )
    );
  }

  const pages = Array.isArray(payload?.data) ? payload.data : [];
  const page = pages.find(
    (item) =>
      typeof item.id === 'string' &&
      item.id.trim().length > 0 &&
      typeof item.access_token === 'string' &&
      item.access_token.trim().length > 0
  );

  if (!page?.id || !page.access_token) {
    throw new Error(
      'No managed Facebook Page with posting permissions was found. Facebook Reels publishing requires a Facebook Page that you manage and authorize during sign-in.'
    );
  }

  const username = page.username?.trim().replace(/^@+/, '') || null;

  return {
    pageId: page.id.trim(),
    pageName: page.name?.trim() || null,
    pageHandle: username ? `@${username}` : null,
    pageAccessToken: page.access_token.trim(),
  };
}

function parseFacebookOptions(raw: unknown): FacebookOptions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  return raw as FacebookOptions;
}

function extractPhaseErrorMessage(
  statusObj: FacebookReelStatusResponse['status']
): string | null {
  const phases = [
    statusObj?.publishing_phase,
    statusObj?.processing_phase,
    statusObj?.uploading_phase,
  ];
  for (const phase of phases) {
    if (!phase?.errors || !Array.isArray(phase.errors)) continue;
    for (const err of phase.errors) {
      if (typeof err?.message === 'string' && err.message.trim().length > 0) {
        return err.code !== undefined
          ? `${err.message.trim()} [code=${err.code}]`
          : err.message.trim();
      }
    }
  }
  return null;
}

export const facebookPublisher: PlatformPublisher = {
  platform: 'facebook',
  usesPkce: false,

  isConfigured(): boolean {
    return getPlatformEnvStatus('facebook').configured;
  },

  missingEnvVars(): string[] {
    return getPlatformEnvStatus('facebook').missingEnvVars;
  },

  getAuthUrl(params: {
    state: string;
    codeChallenge?: string;
    redirectUri: string;
  }): string {
    const { clientId } = getPlatformEnv('facebook');
    const url = new URL(OAUTH_DIALOG_URL);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', params.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', FACEBOOK_SCOPES.join(','));
    url.searchParams.set('state', params.state);
    return url.toString();
  },

  async exchangeCode(params: {
    code: string;
    codeVerifier?: string;
    redirectUri: string;
  }): Promise<OAuthTokenBundle> {
    const { clientId, clientSecret } = getPlatformEnv('facebook');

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
          'Failed to exchange Facebook OAuth authorization code'
        )
      );
    }

    const longLivedUser = await exchangeForLongLivedUserToken(
      shortPayload.access_token,
      clientId,
      clientSecret
    );
    const page = await fetchManagedFacebookPage(longLivedUser.accessToken);

    return {
      externalAccountId: page.pageId,
      accountName: page.pageName,
      accountHandle: page.pageHandle,
      accessToken: page.pageAccessToken,
      refreshToken: longLivedUser.accessToken,
      expiresAt: longLivedUser.expiresAt,
      scopes: [...FACEBOOK_SCOPES],
      metadata: {
        pageId: page.pageId,
      },
    };
  },

  async refreshToken(userToken: string): Promise<OAuthTokenBundle> {
    if (!userToken || userToken.trim().length === 0) {
      throw new Error(
        'Missing Facebook refresh token. Reconnect Facebook in Settings.'
      );
    }

    const { clientId, clientSecret } = getPlatformEnv('facebook');
    const longLivedUser = await exchangeForLongLivedUserToken(
      userToken.trim(),
      clientId,
      clientSecret
    );
    const page = await fetchManagedFacebookPage(longLivedUser.accessToken);

    return {
      externalAccountId: page.pageId,
      accountName: page.pageName,
      accountHandle: page.pageHandle,
      accessToken: page.pageAccessToken,
      refreshToken: longLivedUser.accessToken,
      expiresAt: longLivedUser.expiresAt,
      scopes: [...FACEBOOK_SCOPES],
      metadata: {
        pageId: page.pageId,
      },
    };
  },

  async startPublish(ctx: PublishContext): Promise<PublishStartResult> {
    const pageId = ctx.account.external_account_id?.trim();
    const pageToken = ctx.account.access_token?.trim();
    const videoKey = ctx.contentItem.video_key?.trim();

    if (!pageId) {
      throw new Error(
        'Connected Facebook account is missing its Page ID. Reconnect Facebook in Settings.'
      );
    }
    if (!pageToken) {
      throw new Error(
        'Connected Facebook account is missing its Page access token. Reconnect Facebook in Settings.'
      );
    }
    if (!videoKey) {
      throw new Error(
        'A video must be uploaded before publishing to Facebook Reels.'
      );
    }

    const fbOptions = parseFacebookOptions(ctx.platformPost.platform_options);
    const reelsEndpoint = `${GRAPH_API_BASE}/${encodeURIComponent(pageId)}/video_reels`;

    // Step 1: Initialize upload session
    const startResponse = await fetch(reelsEndpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pageToken}`,
      },
      body: JSON.stringify({ upload_phase: 'start' }),
    });
    const startData =
      await parseJsonSafe<FacebookReelStartResponse>(startResponse);

    if (
      !startResponse.ok ||
      startData?.error ||
      !startData?.video_id ||
      !startData?.upload_url
    ) {
      throw new Error(
        formatMetaError(
          startResponse.status,
          startData,
          'Failed to initialize Facebook Reels upload session'
        )
      );
    }

    const videoId = startData.video_id;
    const uploadUrl = startData.upload_url;

    // Step 2: Instruct Meta rupload to ingest video from R2 presigned GET URL
    const presignedUrl = await createPresignedViewUrl({
      key: videoKey,
      expiresInSeconds: PRESIGNED_VIDEO_EXPIRES_SECONDS,
    });

    const uploadResponse = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `OAuth ${pageToken}`,
        file_url: presignedUrl,
      },
    });
    const uploadData =
      await parseJsonSafe<FacebookReelUploadResponse>(uploadResponse);

    if (
      !uploadResponse.ok ||
      uploadData?.error ||
      uploadData?.success === false
    ) {
      throw new Error(
        formatMetaError(
          uploadResponse.status,
          uploadData,
          uploadData?.message || 'Failed to upload video to Facebook Reels'
        )
      );
    }

    // Step 3: Finalize and publish the Reel
    const description = formatCaption(
      ctx.platformPost.caption,
      Array.isArray(ctx.platformPost.hashtags) ? ctx.platformPost.hashtags : []
    );
    const title = fbOptions.title?.trim() || ctx.platformPost.title?.trim();

    const finishBody: Record<string, unknown> = {
      upload_phase: 'finish',
      video_id: videoId,
      video_state: 'PUBLISHED',
      description,
      ...(title ? { title } : {}),
    };

    const finishResponse = await fetch(reelsEndpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pageToken}`,
      },
      body: JSON.stringify(finishBody),
    });
    const finishData =
      await parseJsonSafe<FacebookReelFinishResponse>(finishResponse);

    if (
      !finishResponse.ok ||
      finishData?.error ||
      finishData?.success === false
    ) {
      throw new Error(
        formatMetaError(
          finishResponse.status,
          finishData,
          finishData?.message || 'Failed to finalize Facebook Reels publication'
        )
      );
    }

    return {
      status: 'processing',
      containerId: videoId,
      responseSummary: {
        videoId,
      },
    };
  },

  async pollStatus(ctx: PollContext): Promise<PublishPollResult> {
    const pageToken = ctx.account.access_token?.trim();
    const videoId = ctx.containerId?.trim();

    if (!pageToken) {
      throw new Error(
        'Connected Facebook account is missing its Page access token. Reconnect Facebook in Settings.'
      );
    }
    if (!videoId) {
      return {
        status: 'failed',
        errorMessage: 'Missing Facebook Reel video ID for status check.',
      };
    }

    const statusUrl = new URL(
      `${GRAPH_API_BASE}/${encodeURIComponent(videoId)}`
    );
    statusUrl.searchParams.set('fields', 'status,permalink_url');

    const response = await fetch(statusUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${pageToken}`,
      },
    });
    const data = await parseJsonSafe<FacebookReelStatusResponse>(response);

    if (!response.ok || data?.error) {
      throw new Error(
        formatMetaError(
          response.status,
          data,
          'Failed to poll Facebook Reel status'
        )
      );
    }

    const videoStatus = data?.status?.video_status?.trim().toLowerCase() ?? '';
    const processingStatus =
      data?.status?.processing_phase?.status?.trim().toLowerCase() ?? '';
    const publishingStatus =
      data?.status?.publishing_phase?.status?.trim().toLowerCase() ?? '';
    const uploadingStatus =
      data?.status?.uploading_phase?.status?.trim().toLowerCase() ?? '';

    const responseSummary: Record<string, unknown> = {
      videoId,
      videoStatus: videoStatus || null,
      ...(processingStatus ? { processingStatus } : {}),
      ...(publishingStatus ? { publishingStatus } : {}),
    };

    const isError =
      videoStatus === 'error' ||
      videoStatus === 'failed' ||
      processingStatus === 'error' ||
      processingStatus === 'failed' ||
      publishingStatus === 'error' ||
      publishingStatus === 'failed' ||
      uploadingStatus === 'error' ||
      uploadingStatus === 'failed';

    if (isError) {
      const phaseMessage = extractPhaseErrorMessage(data?.status);
      return {
        status: 'failed',
        errorMessage: sanitizeText(
          phaseMessage ?? 'Facebook Reel processing failed.'
        ),
        responseSummary,
      };
    }

    const isPublished =
      ((videoStatus === 'ready' || videoStatus === 'published') &&
        publishingStatus !== 'in_progress') ||
      publishingStatus === 'published';

    if (isPublished) {
      return {
        status: 'published',
        platformPostId: videoId,
        publishedUrl: normalizeFbUrl(data?.permalink_url, videoId),
        responseSummary,
      };
    }

    return {
      status: 'processing',
      responseSummary,
    };
  },

  async listChannelPosts(
    ctx: ListChannelPostsContext
  ): Promise<ListChannelPostsResult> {
    const pageId = ctx.account.external_account_id?.trim();
    const pageToken = ctx.account.access_token?.trim();

    if (!pageId || !pageToken) {
      throw new Error(
        'Connected Facebook Page credentials are incomplete. Reconnect Facebook in Settings.'
      );
    }

    const limit = Math.max(1, Math.min(ctx.maxResults ?? 50, 50));
    const warnings: string[] = [];

    const fetchEdge = async (
      edge: 'video_reels' | 'videos',
      edgeLimit: number,
      includeViews: boolean,
      includeScheduled: boolean
    ): Promise<{
      ok: boolean;
      status: number;
      payload: FacebookVideosListResponse | null;
    }> => {
      const fields = [
        'id',
        'title',
        'description',
        'permalink_url',
        'created_time',
        'length',
        ...(includeViews ? ['views'] : []),
        'likes.summary(true).limit(0)',
        'comments.summary(true).limit(0)',
        'thumbnails',
        'status',
        ...(includeScheduled ? ['scheduled_publish_time'] : []),
      ];
      const url = new URL(
        `${GRAPH_API_BASE}/${encodeURIComponent(pageId)}/${edge}`
      );
      url.searchParams.set('fields', fields.join(','));
      url.searchParams.set('limit', String(edgeLimit));

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${pageToken}`,
        },
      });
      const payload = await parseJsonSafe<FacebookVideosListResponse>(response);
      return { ok: response.ok && !payload?.error, status: response.status, payload };
    };

    let reelsResp = await fetchEdge('video_reels', limit, true, false);
    if (!reelsResp.ok && reelsResp.payload?.error?.code === 100) {
      warnings.push(
        'Facebook Reel view counts were unavailable for this Page token; likes and comments were still synced.'
      );
      reelsResp = await fetchEdge('video_reels', limit, false, false);
    }

    if (!reelsResp.ok) {
      throw new Error(
        formatMetaError(
          reelsResp.status,
          reelsResp.payload,
          'Failed to list Facebook Page Reels'
        )
      );
    }

    // Best-effort fetch of Page videos to capture natively scheduled videos.
    const videosResp = await fetchEdge('videos', Math.min(limit, 25), true, true);
    const mergedById = new Map<
      string,
      { item: FacebookVideoItem; isReel: boolean }
    >();

    for (const item of reelsResp.payload?.data ?? []) {
      const id = item.id?.trim();
      if (id) {
        mergedById.set(id, { item, isReel: true });
      }
    }

    if (videosResp.ok) {
      for (const item of videosResp.payload?.data ?? []) {
        const id = item.id?.trim();
        if (id && !mergedById.has(id)) {
          mergedById.set(id, { item, isReel: false });
        }
      }
    }

    const nowMs = Date.now();
    const posts: ChannelPostItem[] = [];

    for (const [id, { item, isReel }] of mergedById.entries()) {
      const videoStatus = item.status?.video_status?.trim().toLowerCase() ?? '';
      if (videoStatus === 'error' || videoStatus === 'failed') {
        continue;
      }

      const scheduledIso = parseScheduledTimeIso(item.scheduled_publish_time);
      const scheduledMs = scheduledIso ? Date.parse(scheduledIso) : Number.NaN;
      const isScheduled =
        videoStatus === 'scheduled' ||
        (scheduledIso !== null && !Number.isNaN(scheduledMs) && scheduledMs > nowMs);

      const description = item.description?.trim() || null;
      const title =
        item.title?.trim() ||
        (description
          ? description.split(/\r?\n/)[0]?.trim().slice(0, 120) || null
          : null);
      const thumbnailUrl =
        item.thumbnails?.data?.[0]?.uri?.trim() || null;

      posts.push({
        externalPostId: id,
        title,
        caption: description,
        mediaType: isReel ? 'reel' : 'video',
        status: isScheduled ? 'scheduled' : 'published',
        publishedUrl: normalizeFbUrl(item.permalink_url, id),
        thumbnailUrl,
        durationSec:
          typeof item.length === 'number' &&
          Number.isFinite(item.length) &&
          item.length >= 0
            ? item.length
            : null,
        publishedAt: isScheduled ? null : item.created_time?.trim() || null,
        scheduledAt: isScheduled ? scheduledIso : null,
        views: toNonNegativeCount(item.views),
        likes: toNonNegativeCount(item.likes?.summary?.total_count),
        comments: toNonNegativeCount(item.comments?.summary?.total_count),
        shares: null,
        rawMetadata: {
          videoStatus: videoStatus || null,
          isReel,
        },
      });
    }

    return { posts, warnings };
  },
};
