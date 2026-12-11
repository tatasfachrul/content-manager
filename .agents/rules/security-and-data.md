---
description: Security, Supabase RLS, OAuth token encryption, and Cloudflare R2 media access rules.
---

# Security, Supabase & Cloudflare R2 Rules

## Single-Owner Auth & Supabase RLS
- Access is controlled directly in Supabase Auth (disable public signups and manage users in Supabase). Enforce authenticated session checks both in `src/proxy.ts` and in `requireOwner()` (`src/lib/auth/owner.ts`).
- Never skip RLS: every table in `supabase/migrations/` must enable `ROW LEVEL SECURITY` with explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies tied to `auth.uid()`.
- Separate Supabase clients strictly:
  - `src/lib/supabase/client.ts` — browser client (anon/publishable key only).
  - `src/lib/supabase/server.ts` — cookie-scoped SSR/Route Handler client (anon/publishable key, subject to RLS).
  - `src/lib/supabase/admin.ts` — service-role client, marked `import 'server-only'`, imported **only** by the private Vercel Schedule publisher and internal background jobs.

## OAuth Tokens & Secrets
- Encrypt `access_token` and `refresh_token` via `AES-256-GCM` (`src/lib/crypto/tokens.ts`) using `TOKEN_ENCRYPTION_KEY` (32 bytes) with a fresh 12-byte random IV per write.
- Store encrypted payloads with version prefix + IV + auth tag + ciphertext so key rotation or format checks stay explicit.
- Never serialize `access_token_enc` or `refresh_token_enc` in API responses, Server Component props, or console/error logs.
- Always validate OAuth `state` against a short-lived `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie on callback, and verify PKCE `code_verifier` for TikTok.

## Cloudflare R2 Media Storage
- Never proxy video or thumbnail file bytes through Next.js API routes. Issue short-lived presigned `PUT` URLs (`<= 15 min` expiry) from `/api/media/presign-upload`.
- Validate `contentType`, `fileSizeBytes`, and `kind` (`video` vs `thumbnail`) before signing:
  - Video: `video/mp4`, `video/quicktime`, max `500 MB`.
  - Thumbnail: `image/jpeg`, `image/png`, `image/webp`, max `10 MB`.
- Namespace every R2 object key under `users/<userId>/content/<contentId>/<kind>-<uuid>.<ext>`.
- `/api/media/presign-view` must verify that the requested key belongs to a `content_items` row owned by the authenticated user before issuing a short-lived presigned `GET` URL (`<= 30 min`).
- When publishing to Meta (IG/FB), generate a fresh short-lived presigned `GET` URL (`<= 60 min`) right before creating the media container; never store signed URLs in Postgres.
