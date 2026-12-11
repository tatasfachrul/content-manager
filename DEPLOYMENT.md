# Deployment Guide — Short-Form Content Manager

This guide covers deploying **Short-Form Content Manager** to production using **Vercel**, **Supabase**, and **Cloudflare R2**, plus incremental setup for **Instagram Reels**, **Facebook Reels**, **YouTube Shorts**, and **TikTok** auto-publishing.

---

## Architecture Overview

| Layer | Service | Role |
| --- | --- | --- |
| Web App & API | **Vercel** (Next.js `16.5.1`, Fluid Compute) | App Router UI (`cacheComponents: true`), owner-locked `src/proxy.ts`, API routes |
| Scheduler | **Vercel Schedules** (`@vercel/schedules`) | Private `publish-due-posts` runner (`vercel.json` → `src/app/api/schedules/publish/route.ts`) |
| Auth & Database | **Supabase** (Postgres + Auth + RLS) | Single-owner email/password auth, RLS-protected tables, atomic `claim_due_platform_posts` RPC |
| Media Storage | **Cloudflare R2** (S3-compatible) | Private bucket with direct browser-to-R2 presigned `PUT` uploads and presigned `GET` previews |

> **Current Implementation Note:** Check [docs/TASKS.md](./docs/TASKS.md) before your first production deploy. `vercel.json` registers the private schedule function `src/app/api/schedules/publish/route.ts` (Phase 4 / `T4.2`). If you deploy before `T4.2` is implemented, temporarily remove the `functions` and `schedules` entries from `vercel.json` until `src/app/api/schedules/publish/route.ts` exists.

---

## Prerequisites

- **Node.js 20+** and `npm`
- **GitHub** (or GitLab/Bitbucket) repository connected to **Vercel**
- **Vercel** account (Hobby supports `*/15 * * * *` schedule cadence; Pro/Enterprise supports up to `* * * * *`)
- **Supabase** project
- **Cloudflare** account with **R2** enabled
- *(Optional, incremental)* Developer apps for Meta (Instagram/Facebook), Google Cloud (YouTube), and/or TikTok

---

## 1. Provision Supabase (Auth + Postgres)

### 1.1 Create Project & Lock Down Auth

1. Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Go to **Authentication → Providers** and ensure **Email** is enabled.
3. Go to **Authentication → Sign In / Providers** (or **User Signups**) and **disable public signups** so only manually provisioned accounts exist.
4. Go to **Authentication → Users → Add User** and create your single owner account with an email address and strong password. Record this exact email for `ALLOWED_USER_EMAIL`.
5. Go to **Authentication → URL Configuration** and set:
   - **Site URL:** `https://your-production-domain.com` (or `https://your-project.vercel.app`)
   - **Redirect URLs:** Add your production URL (and `http://localhost:3000` if testing locally).

### 1.2 Apply Database Migrations

Apply all SQL migrations in `supabase/migrations/` (starting with `supabase/migrations/0001_initial_schema.sql`).

**Option A — Supabase CLI (Recommended):**

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**Option B — Supabase SQL Editor:**

1. Open **SQL Editor** in the Supabase Dashboard.
2. Paste and execute the contents of `supabase/migrations/0001_initial_schema.sql`.

### 1.3 Verify Schema & RLS

Confirm the migration created:
- Tables with RLS enabled: `content_items`, `platform_posts`, `social_accounts`, `publish_logs`
- Function: `public.claim_due_platform_posts(integer)` with `EXECUTE` granted strictly to `service_role` (revoked from `public`, `anon`, and `authenticated`)

### 1.4 Collect Supabase Keys

From **Project Settings → API** (or **API Keys**):
- `NEXT_PUBLIC_SUPABASE_URL` — Project URL (`https://<project-ref>.supabase.co`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Publishable / `anon` key
- `SUPABASE_SERVICE_ROLE_KEY` — Secret / `service_role` key (**server-only**, used exclusively by `src/lib/supabase/admin.ts` inside the private Vercel Schedule runner)

---

## 2. Provision Cloudflare R2 (Media Storage)

Video and thumbnail files upload directly from the browser to R2 via server-signed `PUT` URLs to stay under Vercel's 4.5 MB request body limit.

### 2.1 Create Private Bucket

1. Open **Cloudflare Dashboard → R2 Object Storage → Create bucket**.
2. Name the bucket (for example, `content-manager-media`).
3. Keep public bucket access **disabled**. The app issues short-lived presigned `GET` URLs (`POST /api/media/presign-view`, default 30 min, max 60 min) for previews and Meta container ingestion.

### 2.2 Create Scoped API Token

1. Go to **R2 → Manage R2 API Tokens → Create API token**.
2. Grant **Object Read & Write** permissions scoped specifically to your bucket.
3. Copy:
   - `R2_ACCOUNT_ID` (from the Cloudflare R2 overview sidebar; used as `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`)
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME`

### 2.3 Configure Bucket CORS Policy

In your bucket's **Settings → CORS Policy**, add your production domain (and localhost if sharing the bucket during development):

```json
[
  {
    "AllowedOrigins": [
      "https://your-production-domain.com",
      "https://your-project.vercel.app",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

> **Note:** Remove `http://localhost:3000` from your production bucket CORS if you use separate staging/production buckets.

Upload limits enforced by `POST /api/media/presign-upload`:
- **Videos:** `video/mp4`, `video/quicktime` — up to **500 MB**
- **Thumbnails:** `image/jpeg`, `image/png`, `image/webp` — up to **10 MB**

---

## 3. Generate Application Secrets

Generate a 32-byte base64 key for `AES-256-GCM` encryption of OAuth tokens at rest:

```bash
openssl rand -base64 32
```

Store this value securely as `TOKEN_ENCRYPTION_KEY`.

> **Warning:** Do not rotate `TOKEN_ENCRYPTION_KEY` without a migration plan. Changing this key makes existing encrypted `access_token_enc` / `refresh_token_enc` values in `social_accounts` unreadable, requiring you to reconnect all social accounts in `/settings`.

---

## 4. Configure Environment Variables on Vercel

In **Vercel Project → Settings → Environment Variables**, configure the variables below for **Production** (and **Preview** if you use preview deployments).

### 4.1 Required Core Variables

| Variable | Visibility | Scope | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Public | All | Canonical production URL without trailing slash (e.g. `https://content.yourdomain.com`) |
| `ALLOWED_USER_EMAIL` | Server-only | All | Single owner email allowed past `src/proxy.ts` and `requireOwner()` |
| `TOKEN_ENCRYPTION_KEY` | Secret | All | 32-byte base64 key from `openssl rand -base64 32` |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | All | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | All | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Production / Scheduler | Supabase service-role key (never exposed to browser) |
| `R2_ACCOUNT_ID` | Server-only | All | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | Secret | All | R2 S3 API access key ID |
| `R2_SECRET_ACCESS_KEY` | Secret | All | R2 S3 API secret access key |
| `R2_BUCKET_NAME` | Server-only | All | Private R2 bucket name |
| `R2_PUBLIC_BASE_URL` | Optional | All | Leave blank unless using a custom public R2 domain |

### 4.2 Optional Social Platform Variables (Incremental)

Add these only for the platforms you want active. Unconfigured platforms stay cleanly disabled in `/settings` without breaking the app or other platforms.

| Platform | Variables | Production OAuth Redirect URI(s) |
| --- | --- | --- |
| **Instagram Reels** | `META_APP_ID`, `META_APP_SECRET` | `${NEXT_PUBLIC_APP_URL}/api/oauth/instagram/callback` |
| **Facebook Reels** | `META_APP_ID`, `META_APP_SECRET` | `${NEXT_PUBLIC_APP_URL}/api/oauth/facebook/callback` |
| **YouTube Shorts** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `${NEXT_PUBLIC_APP_URL}/api/oauth/youtube/callback` |
| **TikTok** | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | `${NEXT_PUBLIC_APP_URL}/api/oauth/tiktok/callback` |

---

## 5. Deploy to Vercel

### 5.1 Pre-Deploy Local Check

Run all project quality gates locally before pushing:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

### 5.2 Connect & Deploy

**Via Vercel Dashboard:**
1. Import your Git repository in [Vercel](https://vercel.com/new).
2. Confirm framework preset is **Next.js** (Build Command: `next build`, Output Directory: default).
3. Add all required environment variables from Section 4.
4. Click **Deploy**.

**Via Vercel CLI:**

```bash
npm i -g vercel
vercel login
vercel link
vercel --prod
```

### 5.3 Custom Domain Checklist

If you attach a custom domain in **Vercel → Settings → Domains**, update all four places to match the exact final HTTPS origin:
1. `NEXT_PUBLIC_APP_URL` in Vercel Environment Variables (then redeploy so public client env is rebuilt)
2. Cloudflare R2 bucket **CORS Policy** `AllowedOrigins`
3. Supabase **Authentication → URL Configuration** (`Site URL` and `Redirect URLs`)
4. Social developer console **OAuth Redirect URIs** (Meta, Google, TikTok)

---

## 6. Configure & Verify Vercel Schedules

Scheduled auto-publishing runs via **Vercel Schedules** configured in `vercel.json`:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "functions": {
    "src/app/api/schedules/publish/route.ts": {
      "experimentalTriggers": [
        {
          "type": "schedule/v1beta"
        }
      ]
    }
  },
  "schedules": {
    "publish-due-posts": {
      "schedule": "*/15 * * * *",
      "function": "api/schedules/publish"
    }
  }
}
```

### Key Constraints

- **Private function target:** `api/schedules/publish` is invoked directly by Vercel Schedules (`experimentalTriggers: [{ "type": "schedule/v1beta" }]`) rather than as a public HTTP cron endpoint with `CRON_SECRET`.
- **Next.js 16 `cacheComponents`:** Never add `export const runtime = ...` to `src/app/api/schedules/publish/route.ts` or any other route.
- **Stable schedule name:** Keep `publish-due-posts` unchanged after initial deploy—renaming resets schedule history and state in Vercel.
- **Plan cadence:**
  - **Hobby:** Keep `"schedule": "*/15 * * * *"` (15-minute minimum cadence; do not set `jitter`).
  - **Pro / Enterprise:** Optionally tighten to `"*/5 * * * *"` or `"* * * * *"` (and optionally add `"jitter": 1`).

### Verify Build Output & Schedule Execution

Confirm the compiled function path matches `vercel.json` (`"api/schedules/publish"` without `.func`):

```bash
vercel build
ls .vercel/output/functions/api/schedules/
```

Inspect, manually invoke, and audit schedule runs on production:

```bash
vercel schedules list
vercel schedules invoke publish-due-posts
vercel schedules executions list publish-due-posts --since 7d
```

---

## 7. Production Social Platform OAuth Setup

Configure each platform whenever you are ready to enable auto-publishing for it:

### Instagram Reels & Facebook Reels (Meta Graph API)
- **Prerequisites:** Instagram Business or Creator account linked to a Facebook Page you manage.
- **Developer Console:** [Meta for Developers](https://developers.facebook.com/) → Add **Facebook Login for Business** / **Instagram Graph API**.
- **Scopes:** `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`.
- **Valid OAuth Redirect URIs:**
  - `https://your-production-domain.com/api/oauth/instagram/callback`
  - `https://your-production-domain.com/api/oauth/facebook/callback`
- **Env Vars:** `META_APP_ID`, `META_APP_SECRET`.

### YouTube Shorts (YouTube Data API v3)
- **Developer Console:** [Google Cloud Console](https://console.cloud.google.com/) → Enable **YouTube Data API v3** → Configure OAuth Consent Screen → Create **OAuth 2.0 Client ID (Web application)**.
- **Scopes:** `https://www.googleapis.com/auth/youtube.upload`, `https://www.googleapis.com/auth/youtube.readonly`.
- **Authorized Redirect URI:** `https://your-production-domain.com/api/oauth/youtube/callback`.
- **Env Vars:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **Quota & Visibility Note:** Unverified Google OAuth apps restrict API-uploaded videos to `private` visibility until Google verification is approved. While in Testing mode, add your owner Google email as a **Test User** on the OAuth consent screen.

### TikTok (Content Posting API v2)
- **Developer Console:** [TikTok for Developers](https://developers.tiktok.com/) → Enable **Login Kit** and **Content Posting API**.
- **Scopes:** `user.info.basic`, `video.upload` (Inbox/Drafts), and `video.publish` (Direct Post after audit approval).
- **Redirect URI:** `https://your-production-domain.com/api/oauth/tiktok/callback`.
- **Env Vars:** `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`.
- **Audit Note:** Unaudited TikTok apps can send videos to **TikTok Drafts/Inbox** or post privately (`SELF_ONLY`). Keep **Send to TikTok Drafts** enabled until Direct Post audit is approved.

---

## 8. Post-Deployment Smoke Test Checklist

After deploying to production, verify each critical path:

1. **Auth Gate (`src/proxy.ts`):**
   - Visit `https://your-production-domain.com/board` in an incognito window → redirects to `/login`.
   - Call `POST https://your-production-domain.com/api/media/presign-upload` without cookies → returns `401`.
   - Sign in with an account *not* matching `ALLOWED_USER_EMAIL` (if one exists) → signed out and redirected to `/login?error=unauthorized`.
   - Sign in with `ALLOWED_USER_EMAIL` → reaches `/board`.
2. **Database & RLS:**
   - Create a content item and verify it persists after reload.
3. **Cloudflare R2 Direct Upload & Preview:**
   - Upload a small `.mp4` and `.jpg` thumbnail → confirm direct browser `PUT` succeeds (`200`) with no CORS errors in DevTools and inline video preview loads via presigned `GET`.
4. **Platform OAuth & Settings (`/settings`):**
   - Unconfigured platforms display their exact missing environment variable names.
   - Configured platforms complete OAuth connect → show account handle → tokens stored encrypted in `social_accounts`.
5. **Vercel Schedules (once `T4.2` is deployed):**
   - Run `vercel schedules invoke publish-due-posts` and verify execution succeeds in `vercel schedules executions list publish-due-posts --since 7d` and `publish_logs` records idempotent entries.

---

## 9. Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| Redirect loop or immediate `401` on all pages | Missing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, or `ALLOWED_USER_EMAIL` | Check Vercel Environment Variables and redeploy |
| Signed-in user redirected to `/login?error=unauthorized` | Signed-in Supabase email differs from `ALLOWED_USER_EMAIL` | Match exact email (case-insensitive) in Vercel env and Supabase Users |
| R2 direct upload fails in browser with CORS / preflight error | Production domain missing from R2 CORS `AllowedOrigins` or `AllowedHeaders` missing `Content-Type`/`Content-Length` | Update R2 bucket CORS policy (Section 2.3) |
| `400` on `/api/media/presign-upload` | Unsupported MIME type or file exceeds 500 MB (video) / 10 MB (thumbnail) | Use MP4/MOV (`<= 500 MB`) or JPEG/PNG/WebP (`<= 10 MB`) |
| `vercel build` fails on schedule function target | `src/app/api/schedules/publish/route.ts` not created yet or path mismatch | Ensure route exists and matches `"function": "api/schedules/publish"` in `vercel.json` |
| OAuth callback fails with `redirect_uri_mismatch` | `NEXT_PUBLIC_APP_URL` differs from registered callback URL or has a trailing slash | Set `NEXT_PUBLIC_APP_URL` without trailing slash and register exact `/api/oauth/<platform>/callback` URI |
| Social account tokens fail to decrypt after deploy | `TOKEN_ENCRYPTION_KEY` changed or malformed | Restore original 32-byte base64 key, or disconnect and reconnect accounts in `/settings` |
