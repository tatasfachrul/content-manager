# Implementation Tasks — Short-Form Content Manager

Reference: [PRD.md](./PRD.md)

Track progress using `- [ ]` (pending), `- [/]` (in progress), and `- [x]` (done). Execute phases in order unless tasks are marked parallelizable.

---

## Phase 0 — Project Initialization & Planning Docs

- [x] **T0.1** Initialize Next.js 16.5.1 + TypeScript + Tailwind CSS 4 + ESLint scaffold
- [x] **T0.2** Create Product Requirements Document (`docs/PRD.md`)
- [x] **T0.3** Create Engineering Task Roadmap (`docs/TASKS.md`)
- [x] **T0.4** Configure workspace agent rules (`AGENTS.md`, `.agents/rules/*.md`) and skills (`.agents/skills/*/SKILL.md`)
- [x] **T0.5** Create `.env.example`, `vercel.json`, and comprehensive `README.md` (with R2 CORS & OAuth checklists)

---

## Phase 1 — Foundation, Database, Storage & Auth

### [x] T1.1 Install Core Dependencies
- **Packages:** `@supabase/supabase-js`, `@supabase/ssr`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@vercel/schedules`, `zod`, `lucide-react`
- **Done when:** `package.json` and `package-lock.json` updated; `npm run build` succeeds.

### [x] T1.2 Database Schema & RLS Migration
- **Files:** `supabase/migrations/0001_initial_schema.sql`
- **Scope:**
  - Create enums or `CHECK` constraints for `content_stage`, `social_platform`, `publish_status`, `account_status`.
  - Create tables: `content_items`, `platform_posts` (unique `(content_item_id, platform)`), `social_accounts` (unique `(user_id, platform)`), `publish_logs`.
  - Add indexes: `(user_id, stage)` on `content_items`; `(status, scheduled_at)` on `platform_posts`; `(platform_post_id, created_at desc)` on `publish_logs`; unique `(execution_id, platform_post_id, action)` on `publish_logs`.
  - Add `updated_at` trigger function.
  - Enable RLS on all 4 tables with owner policies (`auth.uid() = user_id` or join through `platform_posts`).
  - Add helper SQL RPC `claim_due_platform_posts(p_limit int)` using `FOR UPDATE SKIP LOCKED` for atomic scheduler claiming.
- **Done when:** Migration SQL parses cleanly and covers all tables, constraints, indexes, and RLS policies.

### [x] T1.3 Shared Domain Types & Zod Schemas
- **Files:** `src/types/content.ts`, `src/lib/validation/schemas.ts`, `src/lib/env.ts`
- **Scope:**
  - Define strict TypeScript types for `ContentItem`, `PlatformPost`, `SocialAccountPublic` (never exposing token ciphertext), `PublishLog`, and `PlatformOptions` per platform.
  - Define Zod schemas for create/update content item, update platform post, presign upload/view requests, and query filters.
  - Add typed env accessor helpers (`getSupabaseEnv()`, `getR2Env()`, `getPlatformEnv(platform)`) that fail clearly when required vars are missing without crashing unconfigured platforms.
- **Done when:** `npx tsc --noEmit` passes with zero errors.

### [x] T1.4 Supabase Clients & Owner-Locked Auth Gate
- **Files:** `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `src/lib/auth/owner.ts`, `src/proxy.ts`, `src/app/(auth)/login/page.tsx`, `src/app/api/auth/logout/route.ts`
- **Scope:**
  - Implement browser, server (cookie-backed `@supabase/ssr`), and service-role admin clients (`server-only` guard on `admin.ts`).
  - Implement `src/proxy.ts` (Next.js 16 Proxy convention, not deprecated `middleware.ts`) to refresh Supabase sessions and enforce authenticated access on protected routes.
  - Implement `requireOwner()` server helper used by all protected Route Handlers and Server Components.
  - Build `/login` page with email/password sign-in and clear unauthorized-email error state.
- **Done when:** Unauthenticated visitors redirect to `/login`; unauthorized emails are blocked; authenticated owner reaches `/board`.

### [x] T1.5 Cloudflare R2 Client & Presigned Media Routes
- **Files:** `src/lib/r2/client.ts`, `src/app/api/media/presign-upload/route.ts`, `src/app/api/media/presign-view/route.ts`
- **Scope:**
  - Configure S3Client for `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` with `region: 'auto'`.
  - Implement `createPresignedUploadUrl`, `createPresignedViewUrl`, `getObjectStream`, and `deleteObject`.
  - Enforce allowed MIME types (`video/mp4`, `video/quicktime`, `image/jpeg`, `image/png`, `image/webp`) and max file size (`500 MB` video, `10 MB` thumbnail) in `presign-upload`.
  - Scope object keys under `users/<userId>/content/<contentId>/<kind>-<uuid>.<ext>` and verify ownership in `presign-view`.
- **Done when:** Presigned `PUT` and `GET` endpoints validate input/ownership and reject disallowed MIME types or oversize files.

### [x] T1.6 App Shell & Navigation
- **Files:** `src/app/(app)/layout.tsx`, `src/app/(app)/page.tsx`, `src/components/layout/AppShell.tsx`, `src/components/layout/Sidebar.tsx`, `src/components/layout/PlatformBadge.tsx`, `src/components/ui/*`
- **Scope:**
  - Protected app layout with `<Suspense>` boundary compatible with Next.js 16 `cacheComponents`.
  - Responsive sidebar/topbar linking `/board`, `/calendar`, `/list`, `/settings`, plus quick "New Content" button and sign-out action.
  - Root `/` redirects to `/board`.
- **Done when:** Navigation renders cleanly on desktop and mobile viewports with zero hydration or Suspense warnings.

---

## Phase 2 — Core Content CRUD, R2 Uploader & UI Views

### [x] T2.1 Content & Platform Posts API Routes
- **Files:** `src/app/api/content/route.ts`, `src/app/api/content/[id]/route.ts`, `src/app/api/content/[id]/platforms/[platform]/route.ts`
- **Scope:**
  - `GET /api/content`: filter by `stage`, `platform`, `status`, `tag`, `search`, `from`/`to` date range; join `platform_posts`.
  - `POST /api/content`: create `content_items` row and initialize all 4 `platform_posts` rows (`instagram`, `youtube`, `facebook`, `tiktok`).
  - `GET /api/content/[id]`: return content item, 4 platform posts, and recent `publish_logs`.
  - `PATCH /api/content/[id]`: update core content metadata, stage, R2 `video_key`/`thumbnail_key`, duration/size.
  - `DELETE /api/content/[id]`: delete DB record (cascade `platform_posts`) and best-effort delete R2 objects.
  - `PATCH /api/content/[id]/platforms/[platform]`: update caption, hashtags, title, `platform_options`, `enabled`, `scheduled_at`, `status` (`draft` ↔ `scheduled`), `published_url`, and manual metrics (`views`, `likes`, `comments`, `shares`, `learnings`).
- **Done when:** Full CRUD works end-to-end with Zod validation and proper HTTP status codes.

### [x] T2.2 Kanban Board (`/board`)
- **Files:** `src/app/(app)/board/page.tsx`, `src/components/board/KanbanBoard.tsx`, `src/components/board/KanbanColumn.tsx`, `src/components/board/ContentCard.tsx`, `src/components/board/NewContentModal.tsx`
- **Scope:**
  - 6 columns: `Idea`, `Scripting`, `Filming`, `Editing`, `Ready`, `Posted`.
  - Quick-add modal creating a new item in any stage.
  - Drag-and-drop plus accessible stage dropdown on each card with optimistic UI updates and rollback on error.
  - Cards display title, tags, video-uploaded indicator, and 4 platform status pills.
- **Done when:** Creating and moving cards updates DB and survives page reload.

### [x] T2.3 Split Single-Piece Editor (`/content/[id]`)
- **Files:** `src/app/(app)/content/[id]/page.tsx`, `src/components/editor/ContentEditor.tsx`, `src/components/editor/MediaUploader.tsx`, `src/components/editor/PlatformTab.tsx`, `src/components/editor/MetricsPanel.tsx`, `src/components/editor/PublishLogList.tsx`
- **Scope:**
  - Left column: Title, tags editor, stage selector, hook & script textareas, notes, and `MediaUploader` (direct browser-to-R2 `PUT` with progress bar + HTML5 9:16 video preview & thumbnail preview via presigned `GET`).
  - Right column: Tabs for `Instagram`, `YouTube Shorts`, `Facebook`, `TikTok` with enable toggle, "Copy from base caption" helper, platform-specific fields (YT title/privacy, TikTok Direct Post vs Drafts mode), timezone-aware `scheduled_at` picker, "Schedule", "Publish Now", and "Retry" buttons, status badge, error banner, live `published_url` input/link, `MetricsPanel`, and `PublishLogList`.
- **Done when:** Video uploads directly to R2, previews inline, and all per-platform variants + manual metrics save cleanly.

### [x] T2.4 Calendar View (`/calendar`)
- **Files:** `src/app/(app)/calendar/page.tsx`, `src/components/calendar/ScheduleCalendar.tsx`, `src/components/calendar/CalendarEventChip.tsx`
- **Scope:**
  - Monthly and Weekly view toggle with Previous / Today / Next navigation.
  - Renders per-platform chips on their `scheduled_at` (or `published_at`) dates, color-coded by platform with status indicator.
  - Clicking a chip navigates to `/content/[id]?platform=<platform>`.
- **Done when:** Scheduled and published items display accurately in local timezone across month and week boundaries.

### [x] T2.5 Filterable Table View (`/list`)
- **Files:** `src/app/(app)/list/page.tsx`, `src/components/list/ContentTable.tsx`, `src/components/list/TableFilters.tsx`
- **Scope:**
  - Filters for search query, workflow stage, platform, publish status, and tag.
  - Displays content title, stage, per-platform status + scheduled/published date, clickable live post URLs, and summed/per-platform manual metrics (`views`, `likes`, `comments`, `shares`).
- **Done when:** All filters compose accurately and handle empty states gracefully.

---

## Phase 3 — Platform OAuth & Publisher Adapters

### [x] T3.1 Token Encryption & Social Account Store
- **Files:** `src/lib/crypto/tokens.ts`, `src/lib/accounts/store.ts`, `src/app/api/accounts/route.ts`, `src/app/api/accounts/[platform]/route.ts`
- **Scope:**
  - Implement `encryptToken(plaintext)` and `decryptToken(ciphertext)` using Node `crypto` `aes-256-gcm` with 12-byte random IV and 16-byte auth tag.
  - Implement server-only account CRUD (`getAccountWithTokens`, `upsertAccountTokens`, `listPublicAccounts`, `disconnectAccount`).
  - `GET /api/accounts` returns public metadata + env configuration readiness per platform (never token values).
  - `DELETE /api/accounts/[platform]` clears tokens and sets status to `disconnected`.
- **Done when:** Unit test or verification script confirms encrypt/decrypt round-trip and tamper detection; API never leaks secrets.

### [x] T3.2 Unified `PlatformPublisher` Interface & Registry
- **Files:** `src/lib/publishers/types.ts`, `src/lib/publishers/index.ts`
- **Scope:**
  - Define `PlatformPublisher` contract: `platform`, `isConfigured()`, `missingEnvVars()`, `getAuthUrl(state, codeChallenge?)`, `exchangeCode(code, codeVerifier?)`, `refreshToken(refreshToken)`, `startPublish(ctx)`, `pollStatus(ctx)`.
  - Implement orchestrator helpers: `publishPlatformPost(platformPostId, executionId)` and `pollProcessingPosts(executionId)` with token auto-refresh, status transitions, and `publish_logs` recording.
- **Done when:** Orchestrator cleanly dispatches to any registered adapter and handles unconfigured/disconnected errors uniformly.

### [x] T3.3 OAuth Start & Callback Routes + `/settings` UI
- **Files:** `src/app/api/oauth/[platform]/start/route.ts`, `src/app/api/oauth/[platform]/callback/route.ts`, `src/app/(app)/settings/page.tsx`, `src/components/settings/PlatformConnectionCard.tsx`
- **Scope:**
  - Generate cryptographically random `state` (and PKCE `code_verifier` for TikTok), store in short-lived `HttpOnly` cookie, redirect to provider authorization URL.
  - Verify `state` on callback, exchange authorization code, fetch profile/channel/page ID, encrypt tokens, upsert into `social_accounts`, redirect back to `/settings` with toast status.
  - Build `/settings` cards showing config checklist, connect/reconnect/disconnect actions, account handle, and token expiry warning.
- **Done when:** Unconfigured platforms show exact missing env vars; configured platforms complete OAuth start/callback safely.

### [x] T3.4 Platform Publisher Adapters (4 Platforms)
- **Files:**
  - `src/lib/publishers/instagram.ts` — Meta Graph API Reels container (`POST /{ig-user-id}/media` with `media_type=REELS` and short-lived R2 presigned `GET` URL) → `pollStatus` (`status_code=FINISHED`) → `POST /{ig-user-id}/media_publish` → fetch `permalink`.
  - `src/lib/publishers/facebook.ts` — Meta Graph API Facebook Reels (`POST /{page-id}/video_reels` `upload_phase=start` → `rupload.facebook.com` upload with `file_url` R2 presigned `GET` → `upload_phase=finish` with `video_state=PUBLISHED`) → `pollStatus`.
  - `src/lib/publishers/youtube.ts` — YouTube Data API v3 resumable upload (`POST /upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`) streaming video bytes from Cloudflare R2 (`GetObjectCommand`), setting title, description, tags, and `privacyStatus`, returning `https://youtube.com/shorts/<videoId>`.
  - `src/lib/publishers/tiktok.ts` — TikTok Content Posting API v2 (`FILE_UPLOAD` init → chunked `PUT` streaming from R2) supporting both Direct Post (`/v2/post/publish/video/init/`) and Drafts/Inbox (`/v2/post/publish/inbox/video/init/`) + `pollStatus` (`/v2/post/publish/status/fetch/`).
- **Done when:** All 4 adapters compile strictly, handle rate limits & platform error payloads cleanly, and never buffer full video files unnecessarily when streaming is supported.

---

## Phase 4 — Auto-Publish Scheduler & Verification

### T4.1 Immediate Publish & Retry API
- **Files:** `src/app/api/publish/[platformPostId]/route.ts`
- **Scope:**
  - Owner-authenticated `POST` route that validates video exists in R2, checks platform account is connected, and invokes `publishPlatformPost` (supports both "Publish Now" from `draft`/`scheduled` and "Retry" from `failed`).
  - Also supports manual status poll trigger when a post is in `processing`.
- **Done when:** Clicking "Publish Now" or "Retry" in `/content/[id]` runs the pipeline and updates UI status/logs immediately.

### [x] T4.2 Vercel Schedules Private Runner
- **Files:** `src/app/api/schedules/publish/route.ts`, `vercel.json`
- **Scope:**
  - Export `POST = handleSchedule(async (metadata) => ...)` using `@vercel/schedules`.
  - Configure `vercel.json` with `experimentalTriggers: [{ "type": "schedule/v1beta" }]` and static `schedules.publish-due-posts` (`*/15 * * * *`, targeting the compiled function path; no public `path` or `CRON_SECRET`).
  - Each run: (1) poll existing `processing` posts, (2) atomically claim due `scheduled` posts via `claim_due_platform_posts`, (3) execute `startPublish`, (4) record every action with `metadata.executionId` in `publish_logs` for idempotency.
  - Ensure no `export const runtime` exists anywhere (Next.js 16 `cacheComponents` compatibility).
- **Done when:** Schedule route compiles cleanly, passes `vercel build` output path check, and is idempotent across repeated invocations with the same `executionId`.

### T4.3 Quality Gates & End-to-End Verification
- **Checks:**
  - `npx tsc --noEmit` — zero TypeScript errors.
  - `npm run lint` — zero ESLint errors.
  - `npm run build` — clean Next.js 16 production build with `cacheComponents: true`.
  - Smoke-test auth redirect (`/board` → `/login`), API `401` when unauthenticated, R2 presign validation, and token encryption round-trip.
  - Verify `vercel.json` schedule function target matches `.vercel/output/functions` when running `vercel build` (if CLI connected).
- **Done when:** All checks pass and all P0 acceptance criteria in `docs/PRD.md` are satisfied.

---

## Phase 5 — Unified Channel Content Hub & Metrics Sync (`/content`)

### [x] T5.1 Documentation Updates
- **Files:** `docs/PRD.md`, `DESIGN.md`, `docs/TASKS.md`, `README.md`, `.env.example`
- **Scope:** Document `/content` requirements (US-8), API scope/capability boundaries, `0002_channel_content_sync.sql` schema, visual spec, and optional env flags (`META_ENABLE_IG_INSIGHTS`, `TIKTOK_ENABLE_VIDEO_LIST`).
- **Done when:** All docs accurately reflect the `/content` feature and architecture.

### [x] T5.2 Database Schema & RLS Migration (`0002`)
- **Files:** `supabase/migrations/0002_channel_content_sync.sql`
- **Scope:**
  - Add `metrics_synced_at` and `metrics_source` to `platform_posts`, plus index on `(user_id, platform, platform_post_id)`.
  - Add `last_synced_at` and `last_sync_error` to `social_accounts`.
  - Create `external_channel_posts` table with unique `(user_id, platform, external_post_id)`, indexes, `updated_at` trigger, and owner-locked RLS policies (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
- **Done when:** Migration SQL parses cleanly and enforces RLS on `external_channel_posts`.

### [x] T5.3 Platform Read/Sync Adapters
- **Files:** `src/lib/publishers/types.ts`, `src/lib/publishers/youtube.ts`, `src/lib/publishers/instagram.ts`, `src/lib/publishers/facebook.ts`, `src/lib/publishers/tiktok.ts`
- **Scope:**
  - Add `listChannelPosts(ctx)` to `PlatformPublisher` contract.
  - Implement channel listing & metrics extraction for YouTube, Instagram (with optional `instagram_manage_insights`), Facebook Reels/Videos, and TikTok (with optional `video.list`).
- **Done when:** All 4 adapters compile strictly and return normalized `ChannelPostItem[]` plus non-fatal scope warnings.

### [x] T5.4 Sync, Reconciliation & Merge Services + APIs
- **Files:** `src/types/content.ts`, `src/lib/validation/schemas.ts`, `src/lib/accounts/store.ts`, `src/lib/channel-content/sync.ts`, `src/lib/channel-content/merge.ts`, `src/app/api/channel-content/route.ts`, `src/app/api/channel-content/sync/route.ts`, `src/app/api/channel-content/link/route.ts`
- **Scope:**
  - Implement `syncConnectedChannels`, canonical URL/ID reconciliation, and non-clobbering metrics sync.
  - Implement `getMergedChannelContent` combining app-managed items (with per-platform breakdown) and unlinked native-app external posts.
  - Expose owner-authenticated `GET /api/channel-content`, `POST /api/channel-content/sync`, and `POST /api/channel-content/link`.
- **Done when:** Sync, merge, and manual link reconciliation work end-to-end with Zod validation and zero admin-client usage.

### [x] T5.5 Sidebar "Content" Menu & `/content` UI
- **Files:** `src/components/layout/Sidebar.tsx`, `src/app/(app)/content/page.tsx`, `src/components/content-hub/ChannelContentHub.tsx`, `src/components/content-hub/ChannelContentFilters.tsx`, `src/components/content-hub/LinkExternalModal.tsx`, `src/components/settings/PlatformConnectionCard.tsx`
- **Scope:**
  - Add **Content** (`/content`) to `NAV_GROUPS` in `Sidebar.tsx`.
  - Build `/content` page with `<Suspense>` skeleton, 4-card KPI strip, sync status bar, filter/sort bar, expandable app-managed rows, native-app remark badges on external rows, and Link-to-app-item modal.
  - Surface subtle scope hints on `/settings` when optional IG/TikTok read scopes are not granted.
- **Done when:** Desktop and mobile views render cleanly with zero hydration or Suspense warnings.

### [x] T5.6 Verification Gates
- **Checks:** `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- **Done when:** All checks pass with zero errors.
- **Staged Rollout Note:** **YouTube Shorts integration prioritized and hardened first** (pagination up to 200 uploads, `playlistNotFound` empty-channel handling, `Private`/`Unlisted` visibility labels, per-channel `Sync YT`). Instagram, Facebook, and TikTok connectors are implemented and ready to activate next.

### [x] T5.7 Account-Switch Detection & DB-Only Cleanup Confirmation
- **Files:** `supabase/migrations/0003_external_post_account_id.sql`, `src/lib/accounts/switch.ts`, `src/lib/accounts/store.ts`, `src/app/api/oauth/[platform]/callback/route.ts`, `src/app/api/channel-content/resolve-switch/route.ts`, `src/components/settings/AccountSwitchModal.tsx`, `src/components/settings/PlatformConnectionCard.tsx`, `src/app/(app)/settings/page.tsx`, `src/components/content-hub/ChannelContentHub.tsx`
- **Done when:** Switching to a different account on the same platform prompts the user to confirm DB-only cleanup of stale cached posts without touching live platform posts.
