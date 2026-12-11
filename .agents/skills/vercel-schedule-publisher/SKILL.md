---
name: vercel-schedule-publisher
description: >-
  Configures, modifies, and verifies the Vercel Schedules auto-publishing runner
  (`src/app/api/schedules/publish/route.ts` and `vercel.json`). Use when working
  on scheduled publishing, idempotency, async container polling, or Vercel
  Schedules configuration.
---

# Vercel Schedule Publisher Workflow

Follow this procedure when setting up or updating the automated publishing scheduler on Vercel.

## Rules & Architecture

1. **Use Vercel Schedules, not legacy Cron Jobs:**
   - Declare schedules under `"schedules"` in `vercel.json` (never `"crons"`).
   - Target a private **`function`** (not a public `"path"` with `CRON_SECRET`).
   - Attach `"experimentalTriggers": [{ "type": "schedule/v1beta" }]` as the **only** trigger on the schedule function in `vercel.json`.
   - Do not export `runtime` in the route file (incompatible with Next.js 16 `cacheComponents: true`).
2. **Handler Signature (`src/app/api/schedules/publish/route.ts`):**
   ```ts
   import { handleSchedule } from '@vercel/schedules';

   export const POST = handleSchedule(async (metadata) => {
     // metadata.name, metadata.executionId, metadata.scheduledAt
   });
   ```
3. **Execution Pipeline (in order):**
   - **Step 1 — Poll In-Flight Async Posts:** Query `platform_posts` with `status = 'processing'` via `src/lib/supabase/admin.ts`. Refresh expiring tokens, call `adapter.pollStatus()`, update to `published` (with `platform_post_id`, `published_url`, `published_at`) or `failed`, and write a `publish_logs` row keyed by `(metadata.executionId, platform_post_id, 'poll')`.
   - **Step 2 — Claim Due Posts Atomically:** Call Postgres RPC `claim_due_platform_posts(p_limit => 10)` which locks rows with `FOR UPDATE SKIP LOCKED` where `enabled = true`, `status = 'scheduled'`, and `scheduled_at <= now()`, transitioning them to `status = 'queued'`.
   - **Step 3 — Start Publishing:** For each claimed post:
     - Check idempotency in `publish_logs` for `(metadata.executionId, platform_post_id, 'start_publish')`. Skip if already recorded.
     - Verify `content_items.video_key` exists and the user's `social_accounts` row for that platform is connected.
     - Refresh OAuth token if expiring within 10 minutes; persist refreshed encrypted tokens immediately.
     - Call `adapter.startPublish()` inside `try/catch`.
     - On success: update `status` (`'processing'` or `'published'`), store `container_id` / `platform_post_id` / `published_url`, and log success.
     - On failure: increment `attempts`, set `status = 'failed'`, save sanitized `error_message`, and log error without throwing out of the loop.
4. **Cadence & Plan Limits:**
   - Default to `"schedule": "*/15 * * * *"` (compatible with Vercel Hobby's 15-minute minimum cadence and jitter window; omit `jitter` on Hobby).
   - On Vercel Pro/Enterprise, cadence can be tightened to `"*/5 * * * *"` or `"* * * * *"` with `"jitter": 1`.
   - Keep the schedule name (`publish-due-posts`) stable — renaming resets Vercel's schedule state and history.

## Verification Steps

1. Run `npm run build` and confirm `src/app/api/schedules/publish/route.ts` compiles cleanly.
2. When deploying or testing with Vercel CLI, verify the compiled output path matches `vercel.json`:
   ```bash
   vercel build
   ls .vercel/output/functions/api/schedules/
   ```
   Ensure `"function"` in `vercel.json` matches the path relative to `.vercel/output/functions` without `.func` (e.g., `"api/schedules/publish"`).
3. Test locally with Vercel CLI:
   ```bash
   vercel dev
   vercel schedules invoke publish-due-posts --local
   ```
4. Verify idempotency by invoking twice and confirming `publish_logs` prevents duplicate uploads for the same `executionId`.
