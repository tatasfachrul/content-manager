# Short-Form Content Manager — Product Requirements Document (PRD)

**Author:** Product & Engineering  
**Status:** Approved for Implementation  
**Target Release:** v1.0 (Personal Single-User Cloud MVP)  
**Target Platforms:** Instagram Reels, YouTube Shorts, Facebook Reels, TikTok  

---

## 1. TL;DR (Executive Summary)

We are building a personal, single-user cloud web application to plan, organize, track, and auto-publish short-form vertical videos (9:16) across **Instagram Reels**, **YouTube Shorts**, **Facebook Reels**, and **TikTok**. Built with Next.js 16 (App Router), Supabase (Auth + Postgres with RLS), Cloudflare R2 (media storage), and Vercel (hosting + Vercel Schedules), the app replaces manual cross-posting and scattered spreadsheets with one streamlined production pipeline. Each social platform connects via its official API behind a unified `PlatformPublisher` adapter so platforms activate incrementally as developer credentials are added.

---

## 2. Problem & Opportunity

- **Target Persona:** Solo short-form video creator publishing vertically formatted clips across Instagram Reels, YouTube Shorts, Facebook Reels, and TikTok from desktop or mobile browsers.
- **User Pain Points:**
  - Uploading the same vertical video four times and rewriting captions, hashtags, and metadata per platform is repetitive and error-prone.
  - Ideas, hooks, scripts, production stages, publish schedules, and post-publish learnings are currently fragmented across notes apps, spreadsheets, and native platform drafts.
  - Native schedulers do not provide a single cross-platform calendar, Kanban production tracker, or unified log of failed/pending uploads.
  - Third-party social publishing SaaS tools add recurring per-channel fees and vendor lock-in for a solo creator workflow.
- **Opportunity:** Combine a full production workflow (idea → script → film → edit → ready → posted) with direct-to-R2 video storage (zero egress fees) and automated scheduled publishing via official platform APIs in a lightweight, self-owned cloud app.
- **Why Now:** All four platforms expose official video publishing endpoints (Meta Graph API for IG/FB Reels, YouTube Data API v3, TikTok Content Posting API v2), and serverless primitives (Supabase RLS, Cloudflare R2 presigned URLs, Vercel Schedules) keep personal cloud operating costs near zero.

---

## 3. Goals & Success Metrics (KPIs)

> Note: Personal usage baselines have not been recorded prior to v1 launch; baseline-dependent targets are marked `[TBD - Requires Baseline Data]`.

- **Primary Metric (North Star):**
  - Cross-platform auto-publish success rate: `>= 98%` of scheduled platform posts with valid OAuth tokens publish without manual intervention (excluding upstream platform outages).
  - Time spent publishing one short-form video to all 4 platforms: `[TBD - Requires Baseline Data]` (target: under 3 minutes from upload to scheduled across all 4 platforms).
- **Secondary Metrics:**
  - Weekly publishing cadence consistency: `[TBD - Requires Baseline Data]`.
  - Percentage of published videos with logged post-publish URLs and manual performance notes: `[TBD - Requires Baseline Data]`.
  - Onboarding time to connect a new platform once developer app keys are available: `< 2 minutes` via `/settings`.
- **Guardrail Metrics:**
  - **Zero duplicate publishes:** Idempotent scheduler execution keyed by `execution_id` and atomic DB row claiming must prevent double-posting on retries or overlapping schedule runs.
  - **Zero token leakage:** OAuth access/refresh tokens never returned to client bundles, browser network responses, or plaintext logs.
  - **Direct upload reliability:** Video uploads up to `500 MB` bypass Vercel's `4.5 MB` function request limit via direct-to-R2 presigned `PUT` URLs.
  - **Auth isolation:** Single-owner access gate blocks all unauthorized sign-ins and API requests (`401`/`403`).

---

## 4. Non-Goals (Out of Scope for v1)

- **Multi-user workspaces & team collaboration:** No multi-tenant organizations, team invites, approval chains, or role hierarchies.
- **Multiple accounts per platform:** v1 supports at most 1 connected account per platform (1 IG Business, 1 FB Page, 1 YT Channel, 1 TikTok account).
- **Non-video formats:** Single-image posts, Instagram/Facebook carousels, Stories, text-only posts, and community polls are excluded from v1.
- **In-browser video editing or transcoding:** No trimming, subtitle burning, aspect-ratio conversion, or FFmpeg pipelines; videos are uploaded ready to publish.
- **Automated background analytics polling:** Views, likes, comments, shares, and learnings support manual entry in v1; v1.1 adds on-demand channel sync (`POST /api/channel-content/sync`) to ingest read-only channel posts, native schedules, and live metrics on demand while retaining manual fallback/overrides.
- **Unified third-party publishing aggregators:** No Ayrshare, Late, Buffer, or Hootsuite integration; v1 uses direct official APIs only.
- **Comment/DM moderation inbox:** No social inbox or comment reply functionality.

---

## 5. User Stories & Functional Requirements

### P0 — MVP Launch Blockers

#### US-1: Owner-Locked Authentication
*As the solo creator, I want my cloud workspace locked to my own email account, so that no one else can view drafts, upload media, or publish to my social channels.*
- **Acceptance Criteria:**
  - [ ] `/login` authenticates via Supabase Auth (email/password or magic link).
  - [ ] Server-side auth check (`src/proxy.ts` + server helpers) rejects unauthenticated sessions; access is controlled in Supabase Auth (public signups disabled).
  - [ ] All Postgres tables enforce Row Level Security (`auth.uid() = user_id`).
  - [ ] Unauthenticated requests to `/board`, `/calendar`, `/content`, `/list`, `/content/[id]`, `/settings`, and protected `/api/*` routes redirect to `/login` or return `401`.

#### US-2: Production Pipeline (Kanban Board)
*As a creator, I want a Kanban board with stages `Idea → Scripting → Filming → Editing → Ready → Posted`, so that I can see every video's production status at a glance.*
- **Acceptance Criteria:**
  - [ ] `/board` displays 6 stage columns with item counts.
  - [ ] User can quick-create a new content item (automatically initializes 4 `platform_posts` rows for IG, YT, FB, TikTok).
  - [ ] User can move cards between stages (drag-and-drop and accessible stage selector) and persist immediately to Postgres.
  - [ ] Each card displays title, tags, media readiness indicator, and 4 compact platform status pills.

#### US-3: Single-Piece Content Editor & Direct R2 Video Upload
*As a creator, I want to edit hook, script, video file, thumbnail, and per-platform variants in one split screen, so that I can tailor captions and schedules for each channel without duplicating work.*
- **Acceptance Criteria:**
  - [ ] `/content/[id]` renders a split layout: core content & media on the left; per-platform tabs (`Instagram`, `YouTube Shorts`, `Facebook`, `TikTok`) on the right.
  - [ ] Video (MP4/MOV) and thumbnail (JPG/PNG/WebP) upload directly from the browser to Cloudflare R2 using server-issued presigned `PUT` URLs with upload progress indicator.
  - [ ] Uploaded video and thumbnail preview inline via short-lived R2 presigned `GET` URLs.
  - [ ] Each platform tab supports: enable/disable toggle, "Copy from base caption" helper, platform-specific caption/hashtags (plus title & privacy for YouTube, Direct Post vs Drafts/Inbox mode for TikTok), and `scheduled_at` date/time picker in the user's timezone.
  - [ ] User can save changes, schedule, or delete the content item (deleting cleans up associated R2 objects).

#### US-4: Calendar & Filterable List Views
*As a creator, I want both a Calendar view and a Filterable Table view, so that I can balance my weekly/monthly schedule and audit past performance.*
- **Acceptance Criteria:**
  - [ ] `/calendar` supports Weekly and Monthly views showing per-platform scheduled and published chips color-coded by platform and status.
  - [ ] Clicking a calendar chip opens `/content/[id]` (or quick reschedule action).
  - [ ] `/list` provides filters by platform, workflow stage, publish status, and tag, plus search by title.
  - [ ] Table displays live `published_url` links and manual metrics (`views`, `likes`, `comments`, `shares`).

#### US-5: Post-Publish Links & Manual Performance Tracking
*As a creator, I want to view the published URL and log manual metrics and learnings per platform, so that I can improve future hooks and scripts.*
- **Acceptance Criteria:**
  - [ ] Successful auto-publish populates `published_url`, `platform_post_id`, and `published_at`.
  - [ ] User can also manually paste/edit `published_url` if a video was posted manually.
  - [ ] User can enter and update `views`, `likes`, `comments`, `shares`, and freeform `learnings` per platform post.

#### US-6: Platform OAuth Connections & Encrypted Token Storage
*As a creator, I want a `/settings` page to connect each social platform independently as soon as I have its API credentials, so that I can roll out auto-publishing one platform at a time.*
- **Acceptance Criteria:**
  - [ ] `/settings` shows all 4 platforms with environment configuration status (`Configured` vs `Missing Env Vars`), connection status (`Connected`, `Expired`, `Disconnected`), connected handle/channel name, and token expiry timestamp.
  - [ ] Platforms without env vars degrade gracefully (show exact missing env keys without breaking the app or other platforms).
  - [ ] OAuth start/callback routes validate CSRF `state` cookies and support PKCE where required (TikTok).
  - [ ] Access and refresh tokens are encrypted server-side with `AES-256-GCM` before saving to `social_accounts`.
  - [ ] User can disconnect an account (clears stored tokens and marks `disconnected`).

#### US-7: Unified Auto-Publishing & Scheduled Execution
*As a creator, I want scheduled posts to publish automatically in the background and support manual "Publish Now" and "Retry", so that my videos go live on time.*
- **Acceptance Criteria:**
  - [ ] Unified `PlatformPublisher` interface implemented for Instagram Reels, Facebook Reels, YouTube Shorts, and TikTok.
  - [ ] Vercel Schedule (`vercel.json` `schedules`) invokes private `handleSchedule` function (`src/app/api/schedules/publish/route.ts`) every 15 minutes (Hobby default; configurable to 1–5 min on Pro).
  - [ ] Scheduler atomically claims due `scheduled` posts (`scheduled_at <= now()`), refreshes expiring tokens, runs `startPublish()`, and polls in-flight `processing` containers (`IG`/`FB`/`TikTok`) until `published` or `failed`.
  - [ ] Every execution logs an entry to `publish_logs` keyed by `execution_id` for auditability and idempotency.
  - [ ] Editor provides "Publish Now" for immediate execution and 1-click "Retry" for `failed` posts with visible error diagnostics.

#### US-8: Unified Channel Content Hub & Cross-Platform Metrics (`/content`)
*As a creator, I want a "Content" page that merges all published and scheduled content across my connected channels (YouTube, Instagram, Facebook, TikTok) and our app database, so I can inspect total reach and engagement in one place while distinguishing native-app uploads from app-managed posts.*
- **Acceptance Criteria:**
  - [ ] Sidebar includes a **"Content"** (`/content`) destination in the primary workspace group.
  - [ ] `/content` merges all **published** and **scheduled** items (plus in-flight `queued`/`processing` and `failed` publish attempts) from both Postgres (`content_items` + `platform_posts`) and connected social channels (`youtube`, `instagram`, `facebook`, `tiktok`).
  - [ ] **App-managed rows (expandable):** Main row aggregates total **Views**, **Engagement** (`Likes + Comments + Shares`, plus engagement rate when views > 0), and **Comments** across platforms, displays combined status and channel chips, and expands to show per-platform rows (status, timestamp, views, likes, comments, shares, engagement rate, metrics source, live URL, and editor link `/content/[id]?platform=<p>`).
  - [ ] **Native/external rows (not in app DB):** Marked clearly with an origin remark (`Posted via YouTube app`, `Posted via Instagram app`, `Posted via Facebook app`, `Posted via TikTok app`), thumbnail, media format badge, status, timestamp, live URL, and that platform's live metrics, plus a **"Link to app item"** reconciliation action to attach a natively-uploaded clip to an existing app `content_item`.
  - [ ] **Hybrid DB cache + on-demand sync:** `POST /api/channel-content/sync` fetches remote posts via `PlatformPublisher.listChannelPosts()`, persists external posts in `external_channel_posts` (RLS owner-locked, tagged with `external_account_id`), reconciles matches by `platform_post_id` or canonical `published_url`, and updates matched `platform_posts` metrics without clobbering manually-entered values for metrics an upstream API does not provide (e.g., YouTube `shares`).
  - [ ] **Account-switch confirmation & DB-only cleanup:** Reconnecting a different account on the same platform (`external_account_id` changed) when cached `external_channel_posts` exist flags `pendingAccountSwitch` and prompts the creator to confirm removing old DB cache rows (never modifying or deleting live posts on the social platform).
  - [ ] **Upstream API scope & capability boundaries:**
    - **YouTube (`youtube.readonly`):** Exposes published videos and natively scheduled videos (`status.publishAt` when `private`), plus `views`, `likes`, and `comments` (`shares` unavailable).
    - **Instagram (`instagram_basic` + optional `instagram_manage_insights`):** Exposes published media plus `likes` and `comments`; setting `META_ENABLE_IG_INSIGHTS=true` unlocks `views` and `shares` via `/insights`. Instagram Graph API does not expose native app drafts or schedules.
    - **Facebook (`pages_read_engagement`):** Exposes Page Reels and videos, including natively scheduled videos (`scheduled_publish_time`), plus `views`, `likes`, and `comments` (`shares` unavailable).
    - **TikTok (optional Display API `video.list`):** Setting `TIKTOK_ENABLE_VIDEO_LIST=true` unlocks published videos plus `views`, `likes`, `comments`, and `shares`. TikTok API does not expose native app schedules.

---

### P1 — Fast Follow (Post-Launch)

- **US-9:** Duplicate an existing content item as a template (copying hashtags and platform defaults).
- **US-10:** Bulk reschedule or drag-to-reschedule directly on the Calendar view.
- **US-11:** Configurable default caption templates & hashtag presets per platform.
- **US-12:** Optional email/webhook alert when a scheduled publish fails or an OAuth token approaches expiry.

### P2 — Future Enhancements

- **US-13:** Single-image & carousel publishing support for Instagram and Facebook.
- **US-14:** Scheduled background metrics refresh (cron/Vercel Schedule) extending on-demand `/content` sync.
- **US-15:** Multiple accounts/channels per platform.

---

## 6. UX/UI & User Flows

### End-to-End Core Loop
1. **Sign In (`/login`)** → Owner authenticates via Supabase Auth → redirected to `/board`.
2. **Connect Channels (`/settings`)** → Verify env status → Connect Meta (IG + FB), YouTube, and/or TikTok via OAuth.
3. **Create & Plan (`/board`)** → Quick-add idea → progress through `Idea → Scripting → Filming → Editing → Ready`.
4. **Produce & Schedule (`/content/[id]`)** → Write hook/script → Upload vertical video & thumbnail directly to R2 → Enable target platforms → Customize captions/options → Pick `scheduled_at` (or click "Publish Now").
5. **Review Schedule (`/calendar`)** → Verify weekly/monthly publishing cadence across all 4 platforms.
6. **Auto-Publish & Learn (`/list` & `/content/[id]`)** → Vercel Schedule publishes at due time → Status flips to `published` with live URL → Creator records views/likes/learnings.
7. **Review Unified Channel Content (`/content`)** → Sync connected channels on demand → Inspect merged published & scheduled posts across app-managed items (expandable per-platform breakdown) and native-app uploads (with origin remark and optional link-to-app-item reconciliation).

### Required UI State Coverage
- **Empty / Onboarding State:** Clear zero-state prompts on `/board`, `/calendar`, `/content`, `/list`, and `/settings` with one-click CTA ("New Content Item", "Sync Channels", or "Connect Platform").
- **Loading / Async Processing State:**
  - Streaming Suspense skeletons for route segments (Next.js 16 `cacheComponents`).
  - Upload progress bar + cancel option during direct R2 video upload.
  - Distinct visual badges for `queued` and `processing` async platform states (e.g., IG/FB/TikTok server-side video encoding).
- **Error & Degraded State:**
  - Missing platform env vars display actionable setup guidance on `/settings` and disable auto-publish actions for that platform only (manual tracking still works).
  - Expired OAuth token banners prompt one-click reconnect.
  - Failed publishes surface exact API error message + timestamp + 1-click "Retry" button.
- **Edge Cases:**
  - Scheduling a post without an uploaded video is blocked with inline validation.
  - Deleting a content item with an active `processing` post warns the user before deletion.
  - Navigating between routes preserves local UI state cleanly under Next.js 16 `<Activity>` navigation.

---

## 7. Technical Considerations & Architecture

### System Architecture
- **Frontend & API:** Next.js `16.5.1` (App Router, `cacheComponents: true`, `partialPrefetching: true`, `src/proxy.ts`), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`).
- **Database & Auth:** Supabase Postgres (with RLS) + Supabase Auth (`@supabase/ssr`).
- **Media Object Storage:** Cloudflare R2 via `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`.
  - Browser uploads directly to R2 via presigned `PUT`.
  - Preview and Meta (`IG`/`FB`) ingestion use short-lived presigned `GET` URLs.
  - YouTube and TikTok adapters stream object bytes server-side from R2 (`GetObjectCommand`).
- **Scheduling & Compute:** Vercel Fluid Compute (Node.js runtime, 300s default timeout; no Edge runtime exports) + **Vercel Schedules** (`vercel.json` `schedules` targeting private `handleSchedule` function with `experimentalTriggers: [{ type: 'schedule/v1beta' }]`).

### Core Data Model (`supabase/migrations/0001_initial_schema.sql` & `0002_channel_content_sync.sql`)
- `content_items`: core creative asset metadata (`title`, `hook`, `script`, `stage`, `tags`, `video_key`, `thumbnail_key`, `video_duration_sec`, `video_size_bytes`, `notes`).
- `platform_posts`: 1 row per `(content_item_id, platform)` storing per-channel overrides (`enabled`, `title`, `caption`, `hashtags`, `platform_options`), scheduling & job tracking (`scheduled_at`, `status`, `container_id`, `platform_post_id`, `published_url`, `error_message`, `attempts`, `published_at`), and metrics (`views`, `likes`, `comments`, `shares`, `learnings`, `metrics_synced_at`, `metrics_source`).
- `social_accounts`: 1 row per `(user_id, platform)` storing external IDs, encrypted OAuth tokens (`access_token_enc`, `refresh_token_enc`), `token_expires_at`, `scopes`, `status`, `last_synced_at`, and `last_sync_error`.
- `publish_logs`: append-only audit log keyed by `execution_id`, `platform_post_id`, `action`, `status`, and sanitized `response_summary`.
- `external_channel_posts`: RLS-protected cache of remote channel posts (`platform`, `external_post_id`, `linked_platform_post_id`, `title`, `caption`, `media_type`, `status`, `published_url`, `thumbnail_url`, `duration_sec`, `published_at`, `scheduled_at`, `views`, `likes`, `comments`, `shares`, `last_synced_at`).

### Security & Privacy
- `AES-256-GCM` authenticated encryption (`TOKEN_ENCRYPTION_KEY`, 32-byte base64/hex) with unique per-record IV + auth tag for all OAuth tokens at rest.
- `SUPABASE_SERVICE_ROLE_KEY` restricted exclusively to `src/lib/supabase/admin.ts` for the private Vercel Schedule runner; all user-initiated routes use session-scoped `src/lib/supabase/server.ts` subject to RLS.
- Zod input validation on all API endpoints; strict MIME type and file size enforcement on R2 presign requests.
- Private Vercel Schedule function has no public route exposure and requires no static `CRON_SECRET`.

---

## 8. Go-to-Market (Personal Launch) & Operational Readiness

- **Rollout Sequence:**
  1. **Local Dev & Dry-Run:** Connect Supabase + Cloudflare R2, verify CRUD, direct R2 uploads, and UI views locally.
  2. **Staged Platform Enablement:** Enable platforms one by one as developer apps are approved (YouTube private test → TikTok Drafts/Inbox → Meta IG/FB Reels).
  3. **Production on Vercel:** Deploy with production env vars, confirm Vercel Schedule activation (`vercel schedules list` / `vercel schedules invoke`), run first live cross-post.
- **Operational Runbooks:**
  - `README.md` covers env configuration, Supabase SQL migration, Cloudflare R2 CORS JSON, and per-platform OAuth developer app setup.
  - `publish_logs` table + Vercel Function logs provide debugging visibility for failed publish jobs.

---

## 9. Risks, Dependencies & Open Questions

### Key Risks & Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| **TikTok App Audit Delay** | Unaudited TikTok apps cannot post publicly via Direct Post (`SELF_ONLY` or Drafts/Inbox only). | Support explicit `Direct Post` vs `Send to TikTok Drafts` toggle in `platform_options` so TikTok works immediately while audit is pending. |
| **Meta Account & Permission Requirements** | Instagram Reels API requires an IG Business/Creator account linked to a Facebook Page and Meta Graph permissions. | Surface explicit prerequisite checklist on `/settings` and detect missing linked IG Business ID during OAuth callback with clear error messaging. |
| **YouTube Unverified OAuth Quota / Privacy Lock** | Unverified Google OAuth projects lock uploaded videos to `private` and default to 10,000 quota units/day (~6 uploads/day at 1,600 units each). | Default visibility selector in YouTube tab (`private` / `unlisted` / `public`) with inline note about Google app verification; plenty of quota for solo creator volume. |
| **Vercel Hobby Jitter (15 min)** | On Vercel Hobby, schedules run at most every 15 minutes with 15-minute jitter. | Set default cadence to `*/15 * * * *`; document tightening to `*/5 * * * *` or `* * * * *` on Pro. |
| **Large Video Upload / Function Timeout** | Uploading videos through Next.js API routes fails above 4.5 MB. | Browser uploads directly to Cloudflare R2 via presigned `PUT`; server-side streaming uploads to YouTube/TikTok benefit from Vercel Fluid Compute's 300s default timeout. |
| **Missing Read/Insights Scopes on Channel Sync** | Instagram `views`/`shares` require `instagram_manage_insights` and TikTok list sync requires `video.list`. | Feature-flag optional scopes (`META_ENABLE_IG_INSIGHTS=true`, `TIKTOK_ENABLE_VIDEO_LIST=true`), surface non-blocking scope warnings on `/content` and `/settings`, and never fail connected platforms. |
| **Channel Sync API Rate Limits** | Repeated manual syncs could hit Meta, YouTube, or TikTok rate limits. | Cache synced posts in `external_channel_posts` with per-channel `last_synced_at`, cap sync to latest 50 items per platform, and isolate per-platform sync errors. |
| **Natively Cross-Posted Duplicates** | A video posted manually via native apps is not automatically linked to an existing `content_item`. | Show an explicit `"Posted via <Platform> app"` remark on unlinked external rows and provide a 1-click **"Link to app item"** modal to reconcile it with an app-managed `content_item`. |

### Open Questions
- [ ] **Timezone default:** Default app calendar and scheduler display to browser local timezone (persisting UTC `timestamptz` in Postgres), or allow a saved preference in `/settings`? *(Default for v1: browser local timezone for display + UTC in Postgres.)*
- [ ] **YouTube Shorts auto-tag:** Automatically append `#Shorts` to YouTube description if absent, or leave strictly user-controlled? *(Default for v1: optional toggle checked off by default, since YouTube classifies vertical videos ≤ 3 min as Shorts automatically.)*
