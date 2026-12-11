import type {
  ContentItem,
  PlatformPost,
  SocialPlatform,
} from '@/types/content';
import type { SocialAccountWithTokens } from '@/lib/accounts/store';

export interface OAuthTokenBundle {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: string | null; // ISO-8601 UTC string or null
  scopes?: string[];
  externalAccountId: string;
  accountName: string | null;
  accountHandle: string | null;
  metadata?: Record<string, unknown>;
}

export interface PublishContext {
  contentItem: ContentItem;
  platformPost: PlatformPost;
  account: SocialAccountWithTokens;
}

export interface PollContext {
  contentItem: ContentItem;
  platformPost: PlatformPost;
  account: SocialAccountWithTokens;
  containerId: string;
}

export type PublishStartResult =
  | {
      status: 'processing';
      containerId: string;
      responseSummary?: Record<string, unknown>;
    }
  | {
      status: 'published';
      platformPostId: string;
      publishedUrl: string;
      responseSummary?: Record<string, unknown>;
    };

export type PublishPollResult =
  | {
      status: 'processing';
      responseSummary?: Record<string, unknown>;
    }
  | {
      status: 'published';
      platformPostId?: string | null;
      publishedUrl?: string | null;
      responseSummary?: Record<string, unknown>;
    }
  | {
      status: 'failed';
      errorMessage: string;
      responseSummary?: Record<string, unknown>;
    };

export interface ListChannelPostsContext {
  account: SocialAccountWithTokens;
  maxResults?: number;
}

export interface ChannelPostItem {
  externalPostId: string;
  title: string | null;
  caption: string | null;
  mediaType: string | null;
  status: 'published' | 'scheduled';
  publishedUrl: string | null;
  thumbnailUrl: string | null;
  durationSec: number | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  rawMetadata?: Record<string, unknown>;
}

export interface ListChannelPostsResult {
  posts: ChannelPostItem[];
  warnings: string[];
}

export interface PlatformPublisher {
  readonly platform: SocialPlatform;
  readonly usesPkce?: boolean;
  isConfigured(): boolean;
  missingEnvVars(): string[];
  getAuthUrl(params: {
    state: string;
    codeChallenge?: string;
    redirectUri: string;
  }): string;
  exchangeCode(params: {
    code: string;
    codeVerifier?: string;
    redirectUri: string;
  }): Promise<OAuthTokenBundle>;
  refreshToken(refreshToken: string): Promise<OAuthTokenBundle>;
  startPublish(ctx: PublishContext): Promise<PublishStartResult>;
  pollStatus(ctx: PollContext): Promise<PublishPollResult>;
  listChannelPosts(ctx: ListChannelPostsContext): Promise<ListChannelPostsResult>;
}

const MAX_ERROR_MESSAGE_LENGTH = 1000;

function extractRawErrorMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error;
  }

  if (error instanceof Error) {
    return error.message || error.name || 'Unknown publishing error';
  }

  if (error && typeof error === 'object') {
    const candidate = error as Record<string, unknown>;
    if (typeof candidate.message === 'string' && candidate.message.trim().length > 0) {
      return candidate.message;
    }
    if (typeof candidate.error === 'string' && candidate.error.trim().length > 0) {
      return candidate.error;
    }
    if (
      candidate.error &&
      typeof candidate.error === 'object' &&
      typeof (candidate.error as Record<string, unknown>).message === 'string'
    ) {
      return String((candidate.error as Record<string, unknown>).message);
    }
  }

  return 'Unknown publishing error';
}

/**
 * Strips bearer/OAuth tokens, query secrets, and presigned signature values from
 * platform error messages and caps the length to 1000 characters.
 */
export function sanitizePlatformError(error: unknown): string {
  let message = extractRawErrorMessage(error);

  // Redact Authorization headers and Bearer/OAuth token prefixes
  message = message.replace(/\b(Bearer|OAuth)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]');
  message = message.replace(
    /\bAuthorization\s*:\s*[^\r\n,;]+/gi,
    'Authorization: [REDACTED]'
  );

  // Redact common secret query parameters and form fields
  message = message.replace(
    /([?&;\s])(access_token|refresh_token|client_secret|fb_exchange_token|code_verifier|X-Amz-Signature|X-Amz-Credential|X-Amz-Security-Token)=([^&\s"']+)/gi,
    '$1$2=[REDACTED]'
  );
  message = message.replace(
    /^(access_token|refresh_token|client_secret|fb_exchange_token|code_verifier|X-Amz-Signature|X-Amz-Credential|X-Amz-Security-Token)=([^&\s"']+)/gi,
    '$1=[REDACTED]'
  );

  // Redact JSON-encoded token fields
  message = message.replace(
    /("(?:access_token|refresh_token|client_secret|fb_exchange_token|code_verifier)"\s*:\s*)"[^"]*"/gi,
    '$1"[REDACTED]"'
  );

  message = message.replace(/\s+/g, ' ').trim();

  if (!message) {
    return 'Unknown publishing error';
  }

  if (message.length > MAX_ERROR_MESSAGE_LENGTH) {
    return `${message.slice(0, MAX_ERROR_MESSAGE_LENGTH - 3)}...`;
  }

  return message;
}

/**
 * Formats a post caption together with normalized, deduplicated hashtags.
 * Skips hashtags already present in the caption (case-insensitive).
 */
export function buildCaptionWithHashtags(
  caption: string | null,
  hashtags: string[]
): string {
  const baseCaption = (caption ?? '').trim();
  const normalizedTags: string[] = [];
  const seen = new Set<string>();
  const lowerCaption = baseCaption.toLowerCase();

  for (const rawTag of hashtags ?? []) {
    const cleaned = rawTag.trim().replace(/^#+/, '').replace(/\s+/g, '');
    if (!cleaned) {
      continue;
    }
    const formatted = `#${cleaned}`;
    const lowerTag = formatted.toLowerCase();
    if (seen.has(lowerTag)) {
      continue;
    }
    seen.add(lowerTag);
    if (!lowerCaption.includes(lowerTag)) {
      normalizedTags.push(formatted);
    }
  }

  if (normalizedTags.length === 0) {
    return baseCaption;
  }

  const tagLine = normalizedTags.join(' ');
  return baseCaption ? `${baseCaption}\n\n${tagLine}` : tagLine;
}
