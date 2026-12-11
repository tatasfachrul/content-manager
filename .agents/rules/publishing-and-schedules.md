---
description: Rules for social platform adapters (Instagram, Facebook, YouTube, TikTok) and Vercel Schedules auto-publishing.
---

# Platform Publishing & Vercel Schedules Rules

## Unified PlatformPublisher Architecture
- Keep all platform-specific HTTP/OAuth/upload logic inside `src/lib/publishers/<platform>.ts` implementing `PlatformPublisher` (`src/lib/publishers/types.ts`).
- UI components and API routes must call the orchestrator (`src/lib/publishers/index.ts`), never platform endpoints directly.
- Every adapter must implement `isConfigured()` and `missingEnvVars()` so unconfigured platforms fail cleanly with setup guidance instead of throwing at startup.
- Respect platform constraints explicitly:
  - **Instagram Reels:** Requires IG Business/Creator account linked to a Facebook Page; async container creation (`REELS`) → poll `status_code` → `media_publish`.
  - **Facebook Reels:** Uses Page access token; `start` → `rupload.facebook.com` upload via R2 presigned `GET` `file_url` → `finish` (`video_state=PUBLISHED`) → poll status.
  - **YouTube Shorts:** Stream bytes from R2 via `GetObjectCommand` into YouTube Data API v3 resumable upload; support `privacyStatus` (`private` / `unlisted` / `public`).
  - **TikTok:** Use `FILE_UPLOAD` chunked streaming from R2 (avoid `PULL_FROM_URL` domain verification friction); expose `Direct Post` vs `Send to TikTok Drafts` (`inbox`) mode in `platform_options`.

## Vercel Schedules & Idempotency
- Use **Vercel Schedules** in `vercel.json` under `"schedules"`, never legacy `"crons"` and never `node-cron` / `setInterval`.
- Target a private **`function`** (`experimentalTriggers: [{ "type": "schedule/v1beta" }]`) wrapped with `handleSchedule` from `@vercel/schedules` — do not expose a public `path` target with `CRON_SECRET`.
- Verify the `function` target path in `vercel.json` matches the compiled `.vercel/output/functions` path (without `.func`).
- Every scheduler invocation must be **idempotent** and **overlap-safe**:
  - Claim due `scheduled` posts atomically via Postgres `FOR UPDATE SKIP LOCKED` (`claim_due_platform_posts`) transitioning `scheduled → queued`.
  - Record `metadata.executionId` in `publish_logs` and skip already-processed `(execution_id, platform_post_id, action)` tuples on redelivery.
  - Refresh expiring OAuth tokens before starting upload or polling status, persisting refreshed encrypted tokens immediately.
  - Catch per-post errors so one failing platform never aborts other due posts in the same run; increment `attempts`, save sanitized `error_message`, and transition status to `failed`.
