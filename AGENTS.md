<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

# Project Rules — Short-Form Content Manager

## Source of Truth
- Product requirements & scope boundaries: `docs/PRD.md`
- Visual design system & tokens: `DESIGN.md`
- Phased engineering tasks & acceptance criteria: `docs/TASKS.md`
- Detailed domain rules: `.agents/rules/`
- Repeatable procedures: `.agents/skills/`

## Stack & Version Anchors
- **Framework:** Next.js `16.5.1` (App Router, `cacheComponents: true`, `partialPrefetching: true`), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`).
- **Database & Auth:** Supabase Postgres (with RLS) + Supabase Auth (`@supabase/ssr`), access controlled in Supabase Auth (disable public signups).
- **Media Storage:** Cloudflare R2 via `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`.
- **Hosting & Cron:** Vercel Fluid Compute + **Vercel Schedules** (`vercel.json` `schedules` targeting a private `handleSchedule` function).

## Non-Negotiable Invariants
1. **Next.js 16 Conventions:** Use `src/proxy.ts` (never deprecated `middleware.ts`). Never export `runtime` (not `'edge'` and not `'nodejs'`) in routes or layouts while `cacheComponents: true` is enabled. Wrap dynamic request-bound components (`cookies()`, Supabase auth, live DB queries) in `<Suspense>` boundaries.
2. **Owner-Locked Auth & RLS:** Every table has Postgres RLS bound to `auth.uid() = user_id`. Every protected Route Handler and Server Component verifies the authenticated owner (`requireOwner()`). Never use `src/lib/supabase/admin.ts` inside user-facing routes — reserve the service-role client strictly for the private Vercel Schedule runner.
3. **Token Security:** OAuth access/refresh tokens must be encrypted server-side with `AES-256-GCM` (`TOKEN_ENCRYPTION_KEY`) before DB persistence. Never return raw or encrypted tokens to the client or log them.
4. **Direct R2 Media Uploads:** Video and thumbnail bytes must upload directly from the browser to Cloudflare R2 via server-issued presigned `PUT` URLs. Never proxy video uploads through Next.js API routes (Vercel 4.5 MB request body limit).
5. **Isolated Platform Adapters:** All Instagram, Facebook, YouTube, and TikTok API logic lives behind `PlatformPublisher` in `src/lib/publishers/`. Unconfigured platforms (missing env vars) must degrade gracefully in UI and never break configured platforms or planning views.
6. **Vercel Schedules Only:** Never use legacy `vercel.json` `crons`, in-process `node-cron`/`setInterval`, or public `path` schedule targets. Use a private `function` target with `handleSchedule` and `experimentalTriggers: [{ "type": "schedule/v1beta" }]`, making every run idempotent via `executionId` in `publish_logs`.
7. **Verification Before Completion:** After code changes, run `npx tsc --noEmit`, `npm run lint`, and `npm run build` and verify zero errors before marking tasks done.
