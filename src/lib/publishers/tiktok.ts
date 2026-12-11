import 'server-only';

import { Readable } from 'node:stream';
import { getPlatformEnv, getPlatformEnvStatus } from '@/lib/env';
import { getObjectStream } from '@/lib/r2/client';
import type { TikTokOptions } from '@/types/content';
import {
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

const TIKTOK_AUTH_URL = 'https://www.tiktok.com/v2/auth/authorize/';
const TIKTOK_TOKEN_URL = 'https://open.tiktokapis.com/v2/oauth/token/';
const TIKTOK_USER_INFO_URL =
  'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username';
const TIKTOK_INBOX_INIT_URL =
  'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';
const TIKTOK_DIRECT_INIT_URL =
  'https://open.tiktokapis.com/v2/post/publish/video/init/';
const TIKTOK_STATUS_FETCH_URL =
  'https://open.tiktokapis.com/v2/post/publish/status/fetch/';
const TIKTOK_VIDEO_LIST_URL =
  'https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,create_time,duration,view_count,like_count,comment_count,share_count';

const SINGLE_CHUNK_MAX_BYTES = 64 * 1024 * 1024; // 64 MiB
const DEFAULT_CHUNK_SIZE_BYTES = 10 * 1024 * 1024; // 10 MiB
const MAX_CHUNKS = 1000;
const MAX_DIRECT_TITLE_LENGTH = 2200;

type NodeFetchRequestInit = RequestInit & { duplex?: 'half' };

interface TikTokApiError {
  code?: string;
  message?: string;
  log_id?: string;
}

interface TikTokTokenResponse {
  open_id?: string;
  scope?: string;
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_expires_in?: number;
  token_type?: string;
  error?: string | TikTokApiError;
  error_description?: string;
}

interface TikTokUserInfoResponse {
  data?: {
    user?: {
      open_id?: string;
      display_name?: string;
      username?: string;
    };
  };
  error?: TikTokApiError;
}

interface TikTokPublishInitResponse {
  data?: {
    publish_id?: string;
    upload_url?: string;
  };
  error?: TikTokApiError;
}

interface TikTokPublishStatusResponse {
  data?: {
    status?: string;
    fail_reason?: string;
    publicaly_available_post_id?: Array<string | number>;
    publicly_available_post_id?: Array<string | number>;
    uploaded_bytes?: number;
  };
  error?: TikTokApiError;
}

interface TikTokVideoItem {
  id?: string;
  title?: string;
  video_description?: string;
  cover_image_url?: string;
  share_url?: string;
  create_time?: number;
  duration?: number;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  share_count?: number;
}

interface TikTokVideoListResponse {
  data?: {
    videos?: TikTokVideoItem[];
    cursor?: number;
    has_more?: boolean;
  };
  error?: TikTokApiError;
}

function toNonNegativeCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.floor(value);
}

function getTikTokScopes(): string[] {
  const scopes = ['user.info.basic', 'video.upload'];
  if (process.env.TIKTOK_ENABLE_DIRECT_POST === 'true') {
    scopes.push('video.publish');
  }
  if (process.env.TIKTOK_ENABLE_VIDEO_LIST === 'true') {
    scopes.push('video.list');
  }
  return scopes;
}

function sanitizeMessage(input: string, maxLength = 240): string {
  return sanitizePlatformError(input).slice(0, maxLength);
}

function computeExpiresAt(expiresIn?: number): string | null {
  if (typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    return null;
  }
  return new Date(Date.now() + expiresIn * 1000).toISOString();
}

function formatHandle(username?: string | null): string | null {
  if (!username) {
    return null;
  }
  const cleaned = username.trim().replace(/^@+/, '');
  return cleaned ? `@${cleaned}` : null;
}

function inferVideoContentType(key: string): string {
  return key.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function hasTikTokError(error?: string | TikTokApiError): boolean {
  if (!error) {
    return false;
  }
  if (typeof error === 'string') {
    return error.trim().length > 0 && error.trim().toLowerCase() !== 'ok';
  }
  return Boolean(error.code && error.code.toLowerCase() !== 'ok');
}

function extractTikTokError(
  error: string | TikTokApiError | undefined,
  errorDescription: string | undefined,
  status: number,
  fallback: string
): string {
  if (typeof error === 'string' && error.trim().length > 0) {
    const detail = errorDescription ? `${error}: ${errorDescription}` : error;
    return `TikTok API error (HTTP ${status}): ${sanitizeMessage(detail)}`;
  }

  if (error && typeof error === 'object' && error.code && error.code !== 'ok') {
    const detail = error.message ? `${error.code}: ${error.message}` : error.code;
    return `TikTok API error (HTTP ${status}): ${sanitizeMessage(detail)}`;
  }

  return `${fallback} (HTTP ${status})`;
}

function toWebReadableStream(
  body: ReadableStream<Uint8Array> | NodeJS.ReadableStream
): ReadableStream<Uint8Array> {
  if ('getReader' in body && typeof body.getReader === 'function') {
    return body;
  }
  return Readable.toWeb(body as Readable) as unknown as ReadableStream<Uint8Array>;
}

async function closeStreamQuietly(
  body: ReadableStream<Uint8Array> | NodeJS.ReadableStream | null
): Promise<void> {
  if (!body) {
    return;
  }
  try {
    if ('cancel' in body && typeof body.cancel === 'function') {
      await body.cancel();
      return;
    }
    if ('destroy' in body && typeof (body as Readable).destroy === 'function') {
      (body as Readable).destroy();
    }
  } catch {
    // Best-effort cleanup only
  }
}

function computeChunkPlan(videoSize: number): {
  chunkSize: number;
  totalChunkCount: number;
} {
  if (videoSize <= SINGLE_CHUNK_MAX_BYTES) {
    return {
      chunkSize: videoSize,
      totalChunkCount: 1,
    };
  }

  const minChunkForLimit = Math.ceil(videoSize / MAX_CHUNKS);
  const chunkSize = Math.min(
    SINGLE_CHUNK_MAX_BYTES,
    Math.max(DEFAULT_CHUNK_SIZE_BYTES, minChunkForLimit)
  );
  // TikTok v2 expects floor(video_size / chunk_size) so the final chunk absorbs
  // the remainder (guaranteed >= chunk_size and < 2 * chunk_size <= 128 MiB).
  const totalChunkCount = Math.max(1, Math.floor(videoSize / chunkSize));

  return { chunkSize, totalChunkCount };
}

function buildDirectPostTitle(ctx: PublishContext): string {
  const baseText =
    ctx.platformPost.caption?.trim() ||
    ctx.platformPost.title?.trim() ||
    ctx.contentItem.title.trim() ||
    '';

  const normalizedLower = baseText.toLowerCase();
  const extraTags = (ctx.platformPost.hashtags ?? [])
    .map((tag) => tag.trim().replace(/^#+/, ''))
    .filter((tag) => tag.length > 0)
    .map((tag) => `#${tag}`)
    .filter((tag) => !normalizedLower.includes(tag.toLowerCase()));

  const combined =
    extraTags.length > 0
      ? baseText
        ? `${baseText} ${extraTags.join(' ')}`
        : extraTags.join(' ')
      : baseText;

  return combined.slice(0, MAX_DIRECT_TITLE_LENGTH);
}

async function fetchTikTokUser(accessToken: string): Promise<{
  openId: string | null;
  displayName: string | null;
  username: string | null;
}> {
  const response = await fetch(TIKTOK_USER_INFO_URL, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const payload = await parseJsonSafe<TikTokUserInfoResponse>(response);

  if (!response.ok || hasTikTokError(payload?.error)) {
    throw new Error(
      extractTikTokError(
        payload?.error,
        undefined,
        response.status,
        'Failed to fetch TikTok user profile'
      )
    );
  }

  const user = payload?.data?.user;
  return {
    openId: user?.open_id?.trim() || null,
    displayName: user?.display_name?.trim() || null,
    username: user?.username?.trim() || null,
  };
}

async function resolveVideoSizeAndType(ctx: PublishContext): Promise<{
  videoSize: number;
  fallbackContentType: string;
}> {
  const videoKey = ctx.contentItem.video_key as string;
  const knownSize = ctx.contentItem.video_size_bytes;

  if (typeof knownSize === 'number' && Number.isFinite(knownSize) && knownSize > 0) {
    return {
      videoSize: Math.floor(knownSize),
      fallbackContentType: inferVideoContentType(videoKey),
    };
  }

  const probe = await getObjectStream({ key: videoKey });
  await closeStreamQuietly(probe.body);

  if (
    typeof probe.contentLength !== 'number' ||
    !Number.isFinite(probe.contentLength) ||
    probe.contentLength <= 0
  ) {
    throw new Error(
      'Could not determine video byte size for TikTok chunked upload.'
    );
  }

  return {
    videoSize: Math.floor(probe.contentLength),
    fallbackContentType:
      probe.contentType?.trim() || inferVideoContentType(videoKey),
  };
}

export const tiktokPublisher: PlatformPublisher = {
  platform: 'tiktok',
  usesPkce: true,

  isConfigured(): boolean {
    return getPlatformEnvStatus('tiktok').configured;
  },

  missingEnvVars(): string[] {
    return getPlatformEnvStatus('tiktok').missingEnvVars;
  },

  getAuthUrl({ state, codeChallenge, redirectUri }): string {
    const { clientId } = getPlatformEnv('tiktok');
    const url = new URL(TIKTOK_AUTH_URL);
    url.searchParams.set('client_key', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', getTikTokScopes().join(','));
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);

    if (codeChallenge) {
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
    }

    return url.toString();
  },

  async exchangeCode({ code, codeVerifier, redirectUri }): Promise<OAuthTokenBundle> {
    const { clientId, clientSecret } = getPlatformEnv('tiktok');

    const form = new URLSearchParams({
      client_key: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });

    if (codeVerifier) {
      form.set('code_verifier', codeVerifier);
    }

    const response = await fetch(TIKTOK_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    });

    const payload = await parseJsonSafe<TikTokTokenResponse>(response);

    if (!response.ok || hasTikTokError(payload?.error) || !payload?.access_token) {
      throw new Error(
        extractTikTokError(
          payload?.error,
          payload?.error_description,
          response.status,
          'Failed to exchange TikTok OAuth authorization code'
        )
      );
    }

    const profile = await fetchTikTokUser(payload.access_token);
    const openId = profile.openId || payload.open_id?.trim() || '';

    if (!openId) {
      throw new Error('TikTok OAuth response did not include an open_id.');
    }

    const scopes = payload.scope
      ? payload.scope.split(/[,\s]+/).filter(Boolean)
      : getTikTokScopes();
    const refreshExpiresAt = computeExpiresAt(payload.refresh_expires_in);

    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token ?? null,
      expiresAt: computeExpiresAt(payload.expires_in),
      scopes,
      externalAccountId: openId,
      accountName: profile.displayName,
      accountHandle: formatHandle(profile.username),
      metadata: {
        openId,
        ...(refreshExpiresAt ? { refreshExpiresAt } : {}),
      },
    };
  },

  async refreshToken(refreshToken: string): Promise<OAuthTokenBundle> {
    if (!refreshToken || refreshToken.trim().length === 0) {
      throw new Error('Cannot refresh TikTok token without a refresh token.');
    }

    const { clientId, clientSecret } = getPlatformEnv('tiktok');

    const form = new URLSearchParams({
      client_key: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const response = await fetch(TIKTOK_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    });

    const payload = await parseJsonSafe<TikTokTokenResponse>(response);

    if (!response.ok || hasTikTokError(payload?.error) || !payload?.access_token) {
      throw new Error(
        extractTikTokError(
          payload?.error,
          payload?.error_description,
          response.status,
          'Failed to refresh TikTok OAuth token'
        )
      );
    }

    let openId = payload.open_id?.trim() || '';
    let displayName: string | null = null;
    let username: string | null = null;

    try {
      const profile = await fetchTikTokUser(payload.access_token);
      if (profile.openId) {
        openId = profile.openId;
      }
      displayName = profile.displayName;
      username = profile.username;
    } catch {
      // Allow token refresh to proceed even if profile lookup temporarily fails.
    }

    const scopes = payload.scope
      ? payload.scope.split(/[,\s]+/).filter(Boolean)
      : undefined;
    const refreshExpiresAt = computeExpiresAt(payload.refresh_expires_in);

    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token ?? refreshToken,
      expiresAt: computeExpiresAt(payload.expires_in),
      ...(scopes ? { scopes } : {}),
      externalAccountId: openId,
      accountName: displayName,
      accountHandle: formatHandle(username),
      ...(openId || refreshExpiresAt
        ? {
            metadata: {
              ...(openId ? { openId } : {}),
              ...(refreshExpiresAt ? { refreshExpiresAt } : {}),
            },
          }
        : {}),
    };
  },

  async startPublish(ctx: PublishContext): Promise<PublishStartResult> {
    const accessToken = ctx.account.access_token;
    if (!accessToken) {
      throw new Error('TikTok account is missing an access token.');
    }

    const videoKey = ctx.contentItem.video_key;
    if (!videoKey) {
      throw new Error('Cannot publish to TikTok without an uploaded video.');
    }

    const rawOptions = (ctx.platformPost.platform_options ?? {}) as TikTokOptions;
    const postMode: NonNullable<TikTokOptions['postMode']> =
      rawOptions.postMode === 'direct_post' ? 'direct_post' : 'inbox_draft';

    const { videoSize, fallbackContentType } = await resolveVideoSizeAndType(ctx);
    const { chunkSize, totalChunkCount } = computeChunkPlan(videoSize);

    const sourceInfo = {
      source: 'FILE_UPLOAD' as const,
      video_size: videoSize,
      chunk_size: chunkSize,
      total_chunk_count: totalChunkCount,
    };

    const initUrl =
      postMode === 'direct_post' ? TIKTOK_DIRECT_INIT_URL : TIKTOK_INBOX_INIT_URL;

    const initBody =
      postMode === 'direct_post'
        ? {
            post_info: {
              title: buildDirectPostTitle(ctx),
              privacy_level: rawOptions.privacyLevel ?? 'SELF_ONLY',
              disable_duet: rawOptions.disableDuet ?? false,
              disable_stitch: rawOptions.disableStitch ?? false,
              disable_comment: rawOptions.disableComment ?? false,
              brand_content_toggle: rawOptions.brandContentToggle ?? false,
              brand_organic_toggle: rawOptions.brandOrganicToggle ?? false,
            },
            source_info: sourceInfo,
          }
        : {
            source_info: sourceInfo,
          };

    const initResponse = await fetch(initUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(initBody),
    });

    const initPayload = await parseJsonSafe<TikTokPublishInitResponse>(initResponse);

    if (
      !initResponse.ok ||
      hasTikTokError(initPayload?.error) ||
      !initPayload?.data?.publish_id ||
      !initPayload?.data?.upload_url
    ) {
      throw new Error(
        extractTikTokError(
          initPayload?.error,
          undefined,
          initResponse.status,
          `Failed to initialize TikTok ${postMode} upload`
        )
      );
    }

    const { publish_id: publishId, upload_url: uploadUrl } = initPayload.data;

    for (let chunkIndex = 0; chunkIndex < totalChunkCount; chunkIndex += 1) {
      const start = chunkIndex * chunkSize;
      const end =
        chunkIndex === totalChunkCount - 1
          ? videoSize - 1
          : start + chunkSize - 1;
      const expectedLength = end - start + 1;

      const chunkObject = await getObjectStream({
        key: videoKey,
        range: `bytes=${start}-${end}`,
      });

      if (!chunkObject.body) {
        throw new Error(
          `Failed to open Cloudflare R2 stream for TikTok chunk ${chunkIndex + 1}/${totalChunkCount}.`
        );
      }

      const contentType = chunkObject.contentType?.trim() || fallbackContentType;

      const putInit: NodeFetchRequestInit = {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(expectedLength),
          'Content-Range': `bytes ${start}-${end}/${videoSize}`,
        },
        body: toWebReadableStream(chunkObject.body),
        duplex: 'half',
      };

      const putResponse = await fetch(uploadUrl, putInit);

      if (!putResponse.ok) {
        throw new Error(
          `TikTok chunk ${chunkIndex + 1}/${totalChunkCount} upload failed (HTTP ${putResponse.status}).`
        );
      }
    }

    return {
      status: 'processing',
      containerId: publishId,
      responseSummary: {
        publishId,
        postMode,
        chunkCount: totalChunkCount,
      },
    };
  },

  async pollStatus(ctx: PollContext): Promise<PublishPollResult> {
    const accessToken = ctx.account.access_token;
    if (!accessToken) {
      throw new Error('TikTok account is missing an access token.');
    }

    const response = await fetch(TIKTOK_STATUS_FETCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        publish_id: ctx.containerId,
      }),
    });

    const payload = await parseJsonSafe<TikTokPublishStatusResponse>(response);

    if (!response.ok || hasTikTokError(payload?.error)) {
      throw new Error(
        extractTikTokError(
          payload?.error,
          undefined,
          response.status,
          'Failed to fetch TikTok publish status'
        )
      );
    }

    const data = payload?.data;
    const tiktokStatus = data?.status;

    if (
      tiktokStatus === 'PUBLISH_COMPLETE' ||
      tiktokStatus === 'SEND_TO_USER_INBOX'
    ) {
      const publicIds =
        data?.publicaly_available_post_id ?? data?.publicly_available_post_id;
      const firstId = publicIds?.[0];
      const platformPostId =
        firstId !== undefined && firstId !== null
          ? String(firstId)
          : ctx.containerId;

      return {
        status: 'published',
        platformPostId,
        publishedUrl: null,
        responseSummary: {
          tiktokStatus,
        },
      };
    }

    if (tiktokStatus === 'FAILED') {
      return {
        status: 'failed',
        errorMessage: data?.fail_reason || 'TikTok publishing failed',
        responseSummary: {
          tiktokStatus,
          ...(data?.fail_reason ? { failReason: data.fail_reason } : {}),
        },
      };
    }

    return {
      status: 'processing',
      responseSummary: {
        tiktokStatus: tiktokStatus ?? 'UNKNOWN',
        ...(typeof data?.uploaded_bytes === 'number'
          ? { uploadedBytes: data.uploaded_bytes }
          : {}),
      },
    };
  },

  async listChannelPosts(
    ctx: ListChannelPostsContext
  ): Promise<ListChannelPostsResult> {
    const accessToken = ctx.account.access_token?.trim();
    if (!accessToken) {
      throw new Error('TikTok account is missing an access token.');
    }

    const hasVideoListScope =
      Array.isArray(ctx.account.scopes) &&
      ctx.account.scopes.includes('video.list');
    if (!hasVideoListScope) {
      return {
        posts: [],
        warnings: [
          'TikTok channel sync requires the Display API video.list scope. Set TIKTOK_ENABLE_VIDEO_LIST=true and reconnect TikTok in Connections.',
        ],
      };
    }

    const targetLimit = Math.max(1, Math.min(ctx.maxResults ?? 50, 60));
    const posts: ChannelPostItem[] = [];
    let cursor: number | undefined;
    let page = 0;

    while (posts.length < targetLimit && page < 3) {
      page += 1;
      const body: Record<string, unknown> = {
        max_count: Math.min(20, targetLimit - posts.length),
      };
      if (cursor !== undefined) {
        body.cursor = cursor;
      }

      const response = await fetch(TIKTOK_VIDEO_LIST_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      });

      const payload = await parseJsonSafe<TikTokVideoListResponse>(response);

      if (!response.ok || hasTikTokError(payload?.error)) {
        throw new Error(
          extractTikTokError(
            payload?.error,
            undefined,
            response.status,
            'Failed to list TikTok channel videos'
          )
        );
      }

      const videos = Array.isArray(payload?.data?.videos)
        ? payload.data.videos
        : [];
      for (const video of videos) {
        const id = video.id?.trim();
        if (!id) continue;

        const caption = video.video_description?.trim() || null;
        const title =
          video.title?.trim() ||
          (caption
            ? caption.split(/\r?\n/)[0]?.trim().slice(0, 120) || null
            : null);

        posts.push({
          externalPostId: id,
          title,
          caption,
          mediaType: 'video',
          status: 'published',
          publishedUrl: video.share_url?.trim() || null,
          thumbnailUrl: video.cover_image_url?.trim() || null,
          durationSec:
            typeof video.duration === 'number' &&
            Number.isFinite(video.duration) &&
            video.duration >= 0
              ? video.duration
              : null,
          publishedAt:
            typeof video.create_time === 'number' &&
            Number.isFinite(video.create_time) &&
            video.create_time > 0
              ? new Date(video.create_time * 1000).toISOString()
              : null,
          scheduledAt: null,
          views: toNonNegativeCount(video.view_count),
          likes: toNonNegativeCount(video.like_count),
          comments: toNonNegativeCount(video.comment_count),
          shares: toNonNegativeCount(video.share_count),
        });
      }

      if (!payload?.data?.has_more || payload?.data?.cursor === undefined) {
        break;
      }
      cursor = payload.data.cursor;
    }

    return { posts, warnings: [] };
  },
};
