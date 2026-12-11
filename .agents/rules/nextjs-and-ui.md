---
description: Next.js 16.5.1 App Router, cacheComponents, TypeScript, and UI standards for the Short-Form Content Manager.
---

# Next.js 16 & UI Rules

## Next.js 16.5.1 Requirements
- Always check `node_modules/next/dist/docs/` before using unfamiliar Next.js APIs.
- Use `src/proxy.ts` exporting `proxy` and `config` for request interception and Supabase session refresh. Do not create `middleware.ts`.
- `next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`:
  - Never export `export const runtime = ...` (neither `'edge'` nor `'nodejs'`) in route handlers, layouts, or pages.
  - Never use legacy `export const dynamic = 'force-dynamic'` or `experimental_ppr` where `cacheComponents` manages streaming.
  - Place dynamic Server Components (reading `cookies()`, auth session, or live Supabase rows) inside `<Suspense fallback={...}>` boundaries so static shells prerender cleanly.
  - Remember that Next.js 16 preserves visited route state with React `<Activity mode="hidden">`; close transient modals/popovers cleanly on navigation or effect cleanup.

## TypeScript & Validation
- Keep `strict: true` clean — no `any`, no unverified type casts on external API or DB payloads.
- Validate all Route Handler request bodies and query params with Zod (`src/lib/validation/schemas.ts`).
- Return consistent JSON error shapes `{ error: string, details?: unknown }` with accurate HTTP status codes (`400`, `401`, `403`, `404`, `409`, `500`).

## UI & UX Standards
- Keep UI focused on creator workflow speed: clean visual hierarchy, clear platform color tokens (Instagram, YouTube, Facebook, TikTok), and explicit status badges (`draft`, `scheduled`, `queued`, `processing`, `published`, `failed`).
- Every async view must handle loading, empty, error, and degraded (unconfigured platform) states explicitly.
- Support keyboard navigation and accessible controls (e.g., Kanban stage moves must work via both drag-and-drop and a standard `<select>`/button menu).
- Format `scheduled_at` and `published_at` in the user's browser timezone in the UI while storing and transmitting ISO-8601 UTC (`timestamptz`) in APIs and Postgres.
