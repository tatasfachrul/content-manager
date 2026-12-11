import 'server-only';

import { Readable } from 'node:stream';
import { getPlatformEnv, getPlatformEnvStatus } from '@/lib/env';
import { getObjectStream } from '@/lib/r2/client';
import type { YouTubeOptions } from '@/types/content';
import {
  sanitizePlatformError,
  type OAuthTokenBundle,
  type PlatformPublisher,
  type PollContext,
  type PublishContext,
  type PublishPollResult,
  type PublishStartResult,
} from './types';

const YOUTUBE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const YOUTUBE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_CHANNELS_URL = 'https://www.googleapis.com/youtube/v3/channels';
const YOUTUBE_VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos';
const YOUTUBE_UPLOAD_URL =
  'https://www.googleapis.com/upload/youtube/v3/videos';

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
] as const;

const MAX_TITLE_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 5000;

type NodeFetchRequestInit = RequestInit & { duplex?: 'half' };

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface GoogleApiErrorResponse {
  error?:
    | string
    | {
        code?: number;
        message?: string;
        errors?: Array<{
          reason?: string;
          message?: string;
        }>;
      };
  error_description?: string;
}

interface YouTubeChannelsResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      customUrl?: string;
    };
  }>;
}

interface YouTubeVideoUploadResponse {
  id?: string;
  status?: {
    uploadStatus?: string;
    privacyStatus?: string;
  };
}

interface YouTubeVideosListResponse {
  items?: Array<{
    id?: string;
    status?: {
      uploadStatus?: string;
      privacyStatus?: string;
      failureReason?: string;
      rejectionReason?: string;
    };
  }>;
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

function formatHandle(customUrl?: string | null): string | null {
  if (!customUrl) {
    return null;
  }
  const trimmed = customUrl.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function extractGoogleError(
  payload: GoogleApiErrorResponse | null,
  status: number,
  fallback: string
): string {
  if (payload && typeof payload.error === 'object' && payload.error !== null) {
    const firstReason = payload.error.errors?.[0]?.reason;
    const rawMessage =
      payload.error.message || payload.error.errors?.[0]?.message || fallback;
    const message = sanitizeMessage(rawMessage);

    if (
      status === 429 ||
      firstReason === 'quotaExceeded' ||
      firstReason === 'dailyLimitExceeded' ||
      firstReason === 'rateLimitExceeded'
    ) {
      return `YouTube API quota or rate limit exceeded (HTTP ${status}): ${message}`;
    }

    if (status === 403) {
      return `YouTube API access forbidden (HTTP 403): ${message}`;
    }

    return `YouTube API error (HTTP ${status}): ${message}`;
  }

  if (payload && typeof payload.error === 'string') {
    const detail = payload.error_description
      ? `${payload.error}: ${payload.error_description}`
      : payload.error;
    return `Google OAuth error (HTTP ${status}): ${sanitizeMessage(detail)}`;
  }

  if (status === 429) {
    return `YouTube API rate limit exceeded (HTTP 429): ${fallback}`;
  }

  if (status === 403) {
    return `YouTube API access forbidden (HTTP 403): ${fallback}`;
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

async function fetchYouTubeChannel(accessToken: string): Promise<{
  id: string;
  title: string | null;
  customUrl: string | null;
}> {
  const url = new URL(YOUTUBE_CHANNELS_URL);
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('mine', 'true');

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const payload = await parseJsonSafe<
    YouTubeChannelsResponse & GoogleApiErrorResponse
  >(response);

  if (!response.ok) {
    throw new Error(
      extractGoogleError(payload, response.status, 'Failed to fetch YouTube channel')
    );
  }

  const channel = payload?.items?.[0];
  if (!channel?.id) {
    throw new Error(
      'No YouTube channel found for the authenticated Google account.'
    );
  }

  return {
    id: channel.id,
    title: channel.snippet?.title?.trim() || null,
    customUrl: channel.snippet?.customUrl?.trim() || null,
  };
}

function buildDescription(caption: string | null, appendShortsTag: boolean): string {
  const trimmed = caption?.trim() ?? '';
  if (!appendShortsTag) {
    return trimmed.slice(0, MAX_DESCRIPTION_LENGTH);
  }

  if (/#shorts\b/i.test(trimmed)) {
    return trimmed.slice(0, MAX_DESCRIPTION_LENGTH);
  }

  if (!trimmed) {
    return '#Shorts';
  }

  const suffix = '\n\n#Shorts';
  const maxBodyLength = MAX_DESCRIPTION_LENGTH - suffix.length;
  return `${trimmed.slice(0, maxBodyLength)}${suffix}`;
}

export const youtubePublisher: PlatformPublisher = {
  platform: 'youtube',
  usesPkce: false,

  isConfigured(): boolean {
    return getPlatformEnvStatus('youtube').configured;
  },

  missingEnvVars(): string[] {
    return getPlatformEnvStatus('youtube').missingEnvVars;
  },

  getAuthUrl({ state, redirectUri }): string {
    const { clientId } = getPlatformEnv('youtube');
    const url = new URL(YOUTUBE_AUTH_URL);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', YOUTUBE_SCOPES.join(' '));
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('include_granted_scopes', 'true');
    url.searchParams.set('state', state);
    return url.toString();
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenBundle> {
    const { clientId, clientSecret } = getPlatformEnv('youtube');

    const form = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });

    const response = await fetch(YOUTUBE_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    });

    const payload = await parseJsonSafe<GoogleTokenResponse>(response);

    if (!response.ok || !payload?.access_token) {
      throw new Error(
        extractGoogleError(
          payload,
          response.status,
          'Failed to exchange Google OAuth authorization code'
        )
      );
    }

    const channel = await fetchYouTubeChannel(payload.access_token);
    const scopes = payload.scope
      ? payload.scope.split(/\s+/).filter(Boolean)
      : [...YOUTUBE_SCOPES];

    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token ?? null,
      expiresAt: computeExpiresAt(payload.expires_in),
      scopes,
      externalAccountId: channel.id,
      accountName: channel.title,
      accountHandle: formatHandle(channel.customUrl),
      metadata: {
        channelId: channel.id,
        customUrl: channel.customUrl,
      },
    };
  },

  async refreshToken(refreshToken: string): Promise<OAuthTokenBundle> {
    if (!refreshToken || refreshToken.trim().length === 0) {
      throw new Error('Cannot refresh YouTube token without a refresh token.');
    }

    const { clientId, clientSecret } = getPlatformEnv('youtube');

    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    });

    const response = await fetch(YOUTUBE_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    });

    const payload = await parseJsonSafe<GoogleTokenResponse>(response);

    if (!response.ok || !payload?.access_token) {
      throw new Error(
        extractGoogleError(
          payload,
          response.status,
          'Failed to refresh Google OAuth token'
        )
      );
    }

    let externalAccountId = '';
    let accountName: string | null = null;
    let accountHandle: string | null = null;
    let metadata: Record<string, unknown> | undefined;

    try {
      const channel = await fetchYouTubeChannel(payload.access_token);
      externalAccountId = channel.id;
      accountName = channel.title;
      accountHandle = formatHandle(channel.customUrl);
      metadata = {
        channelId: channel.id,
        customUrl: channel.customUrl,
      };
    } catch {
      // Allow token refresh to succeed even if the channel lookup temporarily fails.
    }

    const scopes = payload.scope
      ? payload.scope.split(/\s+/).filter(Boolean)
      : undefined;

    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token ?? refreshToken,
      expiresAt: computeExpiresAt(payload.expires_in),
      ...(scopes ? { scopes } : {}),
      externalAccountId,
      accountName,
      accountHandle,
      ...(metadata ? { metadata } : {}),
    };
  },

  async startPublish(ctx: PublishContext): Promise<PublishStartResult> {
    const accessToken = ctx.account.access_token;
    if (!accessToken) {
      throw new Error('YouTube account is missing an access token.');
    }

    const videoKey = ctx.contentItem.video_key;
    if (!videoKey) {
      throw new Error('Cannot publish to YouTube Shorts without an uploaded video.');
    }

    const rawOptions = (ctx.platformPost.platform_options ?? {}) as YouTubeOptions;
    const privacyStatus: NonNullable<YouTubeOptions['privacyStatus']> =
      rawOptions.privacyStatus === 'public' ||
      rawOptions.privacyStatus === 'unlisted' ||
      rawOptions.privacyStatus === 'private'
        ? rawOptions.privacyStatus
        : 'private';
    const madeForKids = rawOptions.madeForKids ?? false;
    const categoryId = rawOptions.categoryId?.trim() || '22';
    const notifySubscribers = rawOptions.notifySubscribers ?? true;
    const appendShortsTag = rawOptions.appendShortsTag ?? true;

    const title = (
      ctx.platformPost.title?.trim() ||
      ctx.contentItem.title.trim() ||
      'Untitled Short'
    ).slice(0, MAX_TITLE_LENGTH);
    const description = buildDescription(ctx.platformPost.caption, appendShortsTag);
    const tags = (ctx.platformPost.hashtags ?? [])
      .map((tag) => tag.trim().replace(/^#+/, ''))
      .filter((tag) => tag.length > 0);

    const r2Object = await getObjectStream({ key: videoKey });
    if (!r2Object.body) {
      throw new Error('Failed to open video stream from Cloudflare R2.');
    }

    const contentType = r2Object.contentType?.trim() || 'video/mp4';
    const contentLength =
      typeof r2Object.contentLength === 'number' && r2Object.contentLength > 0
        ? r2Object.contentLength
        : typeof ctx.contentItem.video_size_bytes === 'number' &&
            ctx.contentItem.video_size_bytes > 0
          ? ctx.contentItem.video_size_bytes
          : undefined;

    let uploadUrl: string | null = null;

    try {
      const initUrl = new URL(YOUTUBE_UPLOAD_URL);
      initUrl.searchParams.set('uploadType', 'resumable');
      initUrl.searchParams.set('part', 'snippet,status');
      initUrl.searchParams.set('notifySubscribers', String(notifySubscribers));

      const initHeaders: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': contentType,
      };
      if (contentLength !== undefined) {
        initHeaders['X-Upload-Content-Length'] = String(contentLength);
      }

      const initResponse = await fetch(initUrl.toString(), {
        method: 'POST',
        headers: initHeaders,
        body: JSON.stringify({
          snippet: {
            title,
            description,
            categoryId,
            ...(tags.length > 0 ? { tags } : {}),
          },
          status: {
            privacyStatus,
            selfDeclaredMadeForKids: madeForKids,
          },
        }),
      });

      if (!initResponse.ok) {
        const errorPayload =
          await parseJsonSafe<GoogleApiErrorResponse>(initResponse);
        throw new Error(
          extractGoogleError(
            errorPayload,
            initResponse.status,
            'Failed to initiate YouTube resumable upload'
          )
        );
      }

      uploadUrl = initResponse.headers.get('location');
      if (!uploadUrl) {
        throw new Error(
          'YouTube resumable upload initiation did not return an upload URL.'
        );
      }
    } catch (error) {
      await closeStreamQuietly(r2Object.body);
      throw error;
    }

    const uploadHeaders: Record<string, string> = {
      'Content-Type': contentType,
    };
    if (contentLength !== undefined) {
      uploadHeaders['Content-Length'] = String(contentLength);
    }

    const uploadInit: NodeFetchRequestInit = {
      method: 'PUT',
      headers: uploadHeaders,
      body: toWebReadableStream(r2Object.body),
      duplex: 'half',
    };

    const uploadResponse = await fetch(uploadUrl, uploadInit);
    const uploadPayload = await parseJsonSafe<
      YouTubeVideoUploadResponse & GoogleApiErrorResponse
    >(uploadResponse);

    if (!uploadResponse.ok) {
      throw new Error(
        extractGoogleError(
          uploadPayload,
          uploadResponse.status,
          'Failed to stream video bytes to YouTube'
        )
      );
    }

    if (!uploadPayload?.id) {
      throw new Error(
        'YouTube video upload completed without returning a video ID.'
      );
    }

    return {
      status: 'published',
      platformPostId: uploadPayload.id,
      publishedUrl: `https://youtube.com/shorts/${uploadPayload.id}`,
      responseSummary: {
        videoId: uploadPayload.id,
        privacyStatus,
        ...(uploadPayload.status?.uploadStatus
          ? { uploadStatus: uploadPayload.status.uploadStatus }
          : {}),
      },
    };
  },

  async pollStatus(ctx: PollContext): Promise<PublishPollResult> {
    const accessToken = ctx.account.access_token;
    if (!accessToken) {
      throw new Error('YouTube account is missing an access token.');
    }

    const url = new URL(YOUTUBE_VIDEOS_URL);
    url.searchParams.set('part', 'status');
    url.searchParams.set('id', ctx.containerId);

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });

    const payload = await parseJsonSafe<
      YouTubeVideosListResponse & GoogleApiErrorResponse
    >(response);

    if (!response.ok) {
      throw new Error(
        extractGoogleError(
          payload,
          response.status,
          'Failed to poll YouTube video status'
        )
      );
    }

    const video = payload?.items?.[0];
    if (!video) {
      return {
        status: 'failed',
        errorMessage: 'YouTube video was not found for the given container ID.',
        responseSummary: {
          videoId: ctx.containerId,
        },
      };
    }

    const videoId = video.id ?? ctx.containerId;
    const uploadStatus = video.status?.uploadStatus;

    if (uploadStatus === 'processed' || uploadStatus === 'uploaded') {
      return {
        status: 'published',
        platformPostId: videoId,
        publishedUrl: `https://youtube.com/shorts/${videoId}`,
        responseSummary: {
          videoId,
          uploadStatus,
          ...(video.status?.privacyStatus
            ? { privacyStatus: video.status.privacyStatus }
            : {}),
        },
      };
    }

    if (
      uploadStatus === 'failed' ||
      uploadStatus === 'rejected' ||
      uploadStatus === 'deleted'
    ) {
      const detail =
        video.status?.failureReason || video.status?.rejectionReason || null;
      return {
        status: 'failed',
        errorMessage: detail
          ? `YouTube video ${uploadStatus}: ${sanitizeMessage(detail)}`
          : `YouTube video status reported ${uploadStatus}.`,
        responseSummary: {
          videoId,
          uploadStatus,
          ...(video.status?.failureReason
            ? { failureReason: video.status.failureReason }
            : {}),
          ...(video.status?.rejectionReason
            ? { rejectionReason: video.status.rejectionReason }
            : {}),
        },
      };
    }

    return {
      status: 'processing',
      responseSummary: {
        videoId,
        uploadStatus: uploadStatus ?? 'unknown',
      },
    };
  },
};
