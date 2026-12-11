---
name: platform-adapter
description: >-
  Implements, modifies, or debugs social media OAuth and auto-publishing adapters
  (Instagram Reels, Facebook Reels, YouTube Shorts, TikTok) behind the unified
  PlatformPublisher interface. Use when adding or updating platform publishing
  logic, OAuth flows, token refresh, or async container polling.
---

# Platform Adapter Workflow

Follow this procedure whenever implementing or updating a social publishing adapter in `src/lib/publishers/`.

## Contract (`src/lib/publishers/types.ts`)

Every adapter implements `PlatformPublisher`:
- `platform`: `'instagram' | 'facebook' | 'youtube' | 'tiktok'`
- `isConfigured(): boolean` & `missingEnvVars(): string[]`
- `getAuthUrl(params: { state: string; codeChallenge?: string; redirectUri: string }): string`
- `exchangeCode(params: { code: string; codeVerifier?: string; redirectUri: string }): Promise<OAuthTokenBundle>`
- `refreshToken(refreshToken: string): Promise<OAuthTokenBundle>`
- `startPublish(ctx: PublishContext): Promise<PublishStartResult>`
- `pollStatus(ctx: PollContext): Promise<PublishPollResult>`

## Platform-Specific Implementation Checklist

### 1. Instagram Reels (`src/lib/publishers/instagram.ts`)
- **OAuth:** Meta OAuth (`META_APP_ID`, `META_APP_SECRET`) with `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`. Exchange short-lived user token for long-lived token (60 days), then discover the linked Facebook Page and its `instagram_business_account.id`.
- **Start Publish:** Generate a 60-minute Cloudflare R2 presigned `GET` URL for `video_key`. Call `POST https://graph.facebook.com/v22.0/{igUserId}/media` with `media_type=REELS`, `video_url`, `caption`, and optional `share_to_feed=true`. Return `{ status: 'processing', containerId: id }`.
- **Poll Status:** Call `GET /{containerId}?fields=status_code,status`. When `status_code === 'FINISHED'`, call `POST /{igUserId}/media_publish` with `creation_id={containerId}`, fetch `permalink`, and return `{ status: 'published', platformPostId, publishedUrl }`. On `ERROR`/`EXPIRED`, return `{ status: 'failed', errorMessage }`.

### 2. Facebook Reels (`src/lib/publishers/facebook.ts`)
- **OAuth:** Shares `META_APP_ID` and `META_APP_SECRET` with `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Store the selected Page ID (`external_account_id`) and Page access token (encrypted).
- **Start Publish:**
  1. `POST https://graph.facebook.com/v22.0/{pageId}/video_reels` with `upload_phase=start` → returns `video_id` and `upload_url`.
  2. `POST {upload_url}` with header `file_url: <R2 presigned GET URL>` and `Authorization: OAuth <pageToken>`.
  3. `POST /{pageId}/video_reels` with `upload_phase=finish`, `video_id`, `video_state=PUBLISHED`, `description`.
  4. Return `{ status: 'processing', containerId: video_id }`.
- **Poll Status:** `GET /{videoId}?fields=status,permalink_url`. Transition to `published` once `status.video_status === 'ready'` (or `published`).

### 3. YouTube Shorts (`src/lib/publishers/youtube.ts`)
- **OAuth:** Google OAuth 2.0 (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) with `https://www.googleapis.com/auth/youtube.upload` and `https://www.googleapis.com/auth/youtube.readonly`, `access_type=offline`, `prompt=consent`. Fetch channel ID + title via `GET /youtube/v3/channels?part=snippet&mine=true`.
- **Start Publish:**
  1. Initiate resumable session: `POST https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status` with JSON metadata (`title`, `description`, `tags`, `privacyStatus` from `platform_options`, defaulting to `'private'`) and `X-Upload-Content-Length` + `X-Upload-Content-Type`.
  2. Stream video bytes directly from Cloudflare R2 (`getObjectStream(video_key)`) into the resumable `Location` URL via `PUT`.
  3. Return `{ status: 'published', platformPostId: id, publishedUrl: 'https://youtube.com/shorts/' + id }`.
- **Poll Status:** Not required for synchronous completion; return current status if called.

### 4. TikTok (`src/lib/publishers/tiktok.ts`)
- **OAuth:** TikTok Login Kit v2 (`TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`) with PKCE (`S256`) and scopes `user.info.basic`, `video.upload`, `video.publish` (only request `video.publish` if Direct Post scope is enabled in developer app, or document toggle).
- **Start Publish:**
  1. Read `platform_options.publishMode` (`'inbox'` default for unaudited apps vs `'direct'`).
  2. Choose endpoint: `/v2/post/publish/inbox/video/init/` (`inbox`) or `/v2/post/publish/video/init/` (`direct`).
  3. Compute `chunk_size` (5 MB–64 MB; single chunk if `video_size_bytes <= 64 MB`) and `total_chunk_count` with `source_info.source = 'FILE_UPLOAD'`.
  4. Stream chunks from R2 (`Range` reads via `GetObjectCommand`) with `PUT` to `upload_url` using `Content-Range: bytes start-end/total`.
  5. Return `{ status: 'processing', containerId: publish_id }`.
- **Poll Status:** `POST /v2/post/publish/status/fetch/` with `{ publish_id }`. Map `PUBLISH_COMPLETE` or `SEND_TO_USER_INBOX` to `published`, `FAILED` to `failed`, and `PROCESSING_*` to `processing`.

## Security & Verification Steps

1. Never log raw tokens, `Authorization` headers, or full OAuth callback URLs.
2. Encrypt returned tokens immediately via `encryptToken()` (`src/lib/crypto/tokens.ts`) before saving to `social_accounts`.
3. Verify `isConfigured()` returns `false` cleanly when env vars are omitted, and `/settings` displays `missingEnvVars()`.
4. Run `npx tsc --noEmit && npm run lint && npm run build`.
