---
name: supabase-r2-workflow
description: >-
  Guides authoring Supabase Postgres migrations with Row Level Security (RLS),
  owner-locked authentication helpers, and Cloudflare R2 presigned upload/view
  media flows. Use when modifying database schema, RLS policies, or R2 media
  handling.
---

# Supabase + Cloudflare R2 Workflow

Follow this procedure when adding or updating Postgres schema, RLS policies, or Cloudflare R2 media endpoints.

## Part A: Supabase Schema & RLS Migrations

1. Place versioned SQL files in `supabase/migrations/` (`0001_initial_schema.sql`, `0002_...sql`).
2. For every new table:
   - Include `user_id uuid not null references auth.users(id) on delete cascade` (or join to an owner-scoped parent table).
   - Enable RLS immediately: `alter table public.<name> enable row level security;`.
   - Define explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies verifying `auth.uid() = user_id`.
   - Add indexes for all API filter and scheduler sort paths (especially `(status, scheduled_at)` on `platform_posts`).
3. For scheduler row claiming, expose a `SECURITY DEFINER` Postgres function (callable only via service role / `revoke all from anon, authenticated`) that claims due rows atomically with `FOR UPDATE SKIP LOCKED` and transitions `status` from `'scheduled'` to `'queued'`.
4. Keep Supabase clients strictly separated:
   - `src/lib/supabase/client.ts` (browser, anon key)
   - `src/lib/supabase/server.ts` (SSR/Route Handlers, cookie session, RLS enforced)
   - `src/lib/supabase/admin.ts` (`import 'server-only'`, service role, scheduler-only)

## Part B: Cloudflare R2 Presigned Media Flow

1. Configure `S3Client` in `src/lib/r2/client.ts`:
   - `region: 'auto'`
   - `endpoint: https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
   - `credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }`
2. **Upload (`POST /api/media/presign-upload`):**
   - Call `requireOwner()` first.
   - Validate request body with Zod: `contentId` (UUID), `kind` (`'video' | 'thumbnail'`), `contentType`, `fileSizeBytes`.
   - Enforce allowlists:
     - `video`: `video/mp4`, `video/quicktime`, `<= 500 * 1024 * 1024` bytes.
     - `thumbnail`: `image/jpeg`, `image/png`, `image/webp`, `<= 10 * 1024 * 1024` bytes.
   - Verify `contentId` exists and belongs to the owner via RLS client.
   - Construct key: `users/${user.id}/content/${contentId}/${kind}-${crypto.randomUUID()}.${ext}`.
   - Sign `PutObjectCommand` with `ContentType` and `ContentLength` (`expiresIn: 900`). Return `{ uploadUrl, objectKey }`.
   - Browser uploads directly with `PUT` (`Content-Type` matching signed value), then `PATCH /api/content/[id]` saves `video_key` or `thumbnail_key`.
3. **Preview (`POST /api/media/presign-view`):**
   - Call `requireOwner()`.
   - Verify the requested `objectKey` starts with `users/${user.id}/` and matches a owned `content_items` row.
   - Sign `GetObjectCommand` (`expiresIn: 1800`) and return `{ viewUrl }`.
4. **Cleanup:** On `DELETE /api/content/[id]`, remove `video_key` and `thumbnail_key` from R2 with `DeleteObjectCommand` (best-effort; log failures without leaving orphaned DB rows).

## Verification Steps

1. Confirm every table in `supabase/migrations/` has `enable row level security` and all 4 CRUD policies.
2. Confirm no user-facing API route imports `src/lib/supabase/admin.ts`.
3. Confirm `/api/media/presign-upload` rejects invalid MIME types and files > 500 MB with `400`.
4. Run `npx tsc --noEmit && npm run lint && npm run build`.
