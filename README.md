# Short-Form Content Manager

A personal, single-user cloud web application to plan, track, and auto-publish short-form vertical videos (9:16) to **Instagram Reels**, **YouTube Shorts**, **Facebook Reels**, and **TikTok**.

## Features

- **Production Pipeline (`/board`):** 6-stage Kanban board (`Idea → Scripting → Filming → Editing → Ready → Posted`) with quick-add modal and per-platform status pills.
- **Schedule Calendar (`/calendar`):** Weekly and monthly publish calendar color-coded by platform and status.
- **Unified Channel Content Hub (`/content`):** Merged view of all published and scheduled content across connected YouTube, Instagram, Facebook, and TikTok channels and the app database, with expandable cross-platform view/engagement/comment breakdowns for app-managed posts and native-app origin remarks plus link reconciliation for external posts.
- **Filterable Library (`/list`):** Search and filter across platform, workflow stage, publish status, and tags with live post links and manual performance metrics.
- **Split Content Editor (`/content/[id]`):** Manage hooks, scripts, direct-to-R2 vertical video & thumbnail uploads with inline preview, per-platform caption/hashtag/option variants, scheduling, **Publish Now**, **Retry**, execution logs, and manual metrics (`views`, `likes`, `comments`, `shares`, `learnings`).
- **Incremental Platform Connections (`/settings`):** Unified `PlatformPublisher` adapter behind official APIs—connect Instagram, YouTube, Facebook, or TikTok independently as soon as each platform's developer credentials are configured.
- **Owner-Locked Security:** Supabase Auth (disable public signups in Supabase), Postgres Row Level Security (RLS) on every table, and `AES-256-GCM` encryption for OAuth tokens at rest.

## Tech Stack

- **Framework:** Next.js 16 (App Router, `cacheComponents`, `src/proxy.ts`), React 19, TypeScript, Tailwind CSS 4
- **Auth & Database:** Supabase (Auth + Postgres + RLS)
- **Media Storage:** Cloudflare R2 (`@aws-sdk/client-s3` + presigned `PUT`/`GET` URLs)
- **Hosting & Automation:** Vercel Fluid Compute + **Vercel Schedules** (`handleSchedule`)

## Project Documentation

- Product Requirements: [docs/PRD.md](./docs/PRD.md)
- Visual Design System: [DESIGN.md](./DESIGN.md)
- Implementation Task Roadmap: [docs/TASKS.md](./docs/TASKS.md)
- Agent Rules & Skills: [AGENTS.md](./AGENTS.md), `.agents/rules/`, `.agents/skills/`

## Folder Structure

```text
.
├── .agents/
│   ├── rules/                         # Domain-specific agent rules
│   └── skills/                        # Repeatable engineering runbooks
├── docs/
│   ├── PRD.md                         # Product Requirements Document
│   └── TASKS.md                       # Phased engineering task tracker
├── supabase/
│   └── migrations/
│       ├── 0001_initial_schema.sql         # Tables, indexes, RLS policies, atomic claim RPC
│       ├── 0002_channel_content_sync.sql   # Channel sync cache, metrics timestamps, RLS
│       └── 0003_external_post_account_id.sql # Account ID tagging for safe switch cleanup
├── src/
│   ├── app/
│   │   ├── (auth)/login/                 # Owner-locked sign-in
│   │   ├── (app)/                        # Protected app shell: board, calendar, content, list, content/[id], settings
│   │   └── api/                          # content, channel-content, media (R2 presign), oauth, publish, schedules/publish
│   ├── components/                       # ui, layout, board, calendar, content-hub, list, editor, settings
│   ├── lib/
│   │   ├── auth/                      # Owner verification helper
│   │   ├── crypto/                    # AES-256-GCM token encryption
│   │   ├── publishers/                # PlatformPublisher interface + IG, FB, YT, TikTok adapters
│   │   ├── r2/                        # Cloudflare R2 S3Client & presign helpers
│   │   ├── supabase/                  # client.ts, server.ts, admin.ts (scheduler-only)
│   │   └── validation/                # Zod schemas
│   ├── types/                         # Shared domain types
│   └── proxy.ts                       # Next.js 16 Proxy (session refresh + owner email gate)
├── .env.example
├── vercel.json                        # Vercel Schedules config
└── AGENTS.md
```

---

## Local Setup

### 1. Install Dependencies & Configure Environment

```bash
npm install
cp .env.example .env.local
```

Generate a 32-byte encryption key for `TOKEN_ENCRYPTION_KEY`:

```bash
openssl rand -base64 32
```

Fill in `TOKEN_ENCRYPTION_KEY`, Supabase credentials, and Cloudflare R2 credentials in `.env.local`. Social platform credentials can be added incrementally at any time.

### 2. Supabase Setup

1. Create a Supabase project and enable **Email** auth in Authentication → Providers.
2. Create your owner account in Supabase Auth (disable public signups in Supabase Auth settings so only your account can sign in).
3. Apply `supabase/migrations/0001_initial_schema.sql`, `supabase/migrations/0002_channel_content_sync.sql`, and `supabase/migrations/0003_external_post_account_id.sql` via Supabase SQL Editor or `supabase db push`.

### 3. Cloudflare R2 Setup & CORS Policy

1. Create a private R2 bucket (e.g., `content-manager-media`).
2. Create an R2 API Token with **Object Read & Write** permission scoped to that bucket and copy `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` into `.env.local`.
3. Add the following CORS policy to your R2 bucket (Settings → CORS Policy) so browser direct uploads and video previews work:

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:3000",
      "https://your-production-domain.vercel.app"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Social Platform OAuth Setup Checklists

Each platform activates automatically in `/settings` once its environment variables are present.

### Instagram Reels & Facebook Reels (Meta Graph API)
- **Prerequisites:** An Instagram Business or Creator account linked to a Facebook Page.
- **Meta Developer App:** Create a Meta App with Facebook Login for Business / Instagram Graph API products.
- **Scopes:** `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, and optional `instagram_manage_insights` (set `META_ENABLE_IG_INSIGHTS=true` for Instagram Reel views & shares sync in `/content`).
- **Redirect URIs:**
  - `${NEXT_PUBLIC_APP_URL}/api/oauth/instagram/callback`
  - `${NEXT_PUBLIC_APP_URL}/api/oauth/facebook/callback`
- **Env Vars:** `META_APP_ID`, `META_APP_SECRET`, optional `META_ENABLE_IG_INSIGHTS`.

### YouTube Shorts (YouTube Data API v3)
- **Google Cloud Project:** Enable **YouTube Data API v3** and create an OAuth 2.0 Web Application Client.
- **Scopes:** `https://www.googleapis.com/auth/youtube.upload`, `https://www.googleapis.com/auth/youtube.readonly`.
- **Redirect URI:** `${NEXT_PUBLIC_APP_URL}/api/oauth/youtube/callback`.
- **Env Vars:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **Note:** Unverified Google OAuth apps restrict API-uploaded videos to `private` visibility until Google verification is completed; testing and uploading to your own channel works immediately.

### TikTok (Content Posting API v2)
- **TikTok Developer Portal:** Create an app and enable **Login Kit** and **Content Posting API**.
- **Scopes:** `user.info.basic`, `video.upload` (for Drafts/Inbox), optional `video.publish` (set `TIKTOK_ENABLE_DIRECT_POST=true` for Direct Post once approved), and optional `video.list` (set `TIKTOK_ENABLE_VIDEO_LIST=true` for `/content` channel sync).
- **Redirect URI:** `${NEXT_PUBLIC_APP_URL}/api/oauth/tiktok/callback`.
- **Env Vars:** `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, optional `TIKTOK_ENABLE_DIRECT_POST`, optional `TIKTOK_ENABLE_VIDEO_LIST`.
- **Note:** Unaudited TikTok apps can send videos to **TikTok Drafts/Inbox** or post privately (`SELF_ONLY`). Use the **Send to TikTok Drafts** toggle in the editor until TikTok approves Direct Post audit.

---

## Deployment & Vercel Schedules

1. Push to GitHub and import the repository in Vercel.
2. Add all environment variables from `.env.example` (setting `NEXT_PUBLIC_APP_URL` to your production URL and updating your R2 CORS `AllowedOrigins` and OAuth redirect URIs).
3. Deploy — `vercel.json` automatically registers the private `publish-due-posts` schedule (`*/15 * * * *` on Hobby; can be tightened to `*/5 * * * *` or `* * * * *` on Pro).
4. Inspect or manually trigger the schedule using Vercel CLI:

```bash
vercel schedules list
vercel schedules invoke publish-due-posts
vercel schedules executions list publish-due-posts --since 7d
```
