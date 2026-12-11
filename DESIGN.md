# DESIGN.md - Short-Form Content Manager

## 1. Visual Theme & Atmosphere
The interface should feel like a **bright daylight video production desk**: focused, tactile, and built for daily creator workflows across Instagram Reels, YouTube Shorts, Facebook Reels, and TikTok. It should never feel like a generic SaaS marketing site, a noisy social feed, or a gamified tracker.

- **Theme Choice (Bright Daylight Studio):** An off-white canvas (`#F7F8FA`) paired with crisp white work surfaces (`#FFFFFF`) and a calm soft-blue primary accent (`#366BB3`) keeps script reading, caption editing, and multi-channel scheduling effortless during daytime sessions. Vertical 9:16 video previews sit inside a dedicated dark matte frame (`#141923`) so video edges and colors remain accurate against the bright workspace.
- **Liveliness Dials (Intentional Baseline):**
  - **ENERGY: 2 (Balanced)** - Clear soft-blue primary actions and crisp contrast without decorative glows or visual noise.
  - **RHYTHM: 2 (Structured with View-Specific Layouts)** - Each route adapts to the job it performs (6-column Kanban pipeline, calendar schedule grid, dense library table, asymmetric 9:16 split studio editor, connection cards).
  - **MOTION: 1 (Functional Feedback Only)** - Subtle state transitions (`120ms-180ms ease-out`) on hover, focus, drag-and-drop placement, upload progress bars, and tab switches. No looping pulses, bounces, or ambient animations. All non-essential transitions disable under `prefers-reduced-motion: reduce`.

---

## 2. Color Palette

All text and interactive color pairings are verified against WCAG 2.2 AA (`>= 4.5:1` for normal text, `>= 3.0:1` for interactive boundaries and large text).

### Core Neutrals & Soft Blue Accent
- **Canvas Background (`--bg-canvas`):** `#F7F8FA` (Warm-cool off-white studio paper; reduces pure-white glare across large workspaces).
- **Primary Surface / Cards (`--bg-surface`):** `#FFFFFF` (Kanban cards, sidebar rail, editor panels, table container, settings cards, input wells).
- **Elevated / Well Surface (`--bg-elevated`):** `#EEF2F7` (Secondary buttons, active navigation item, neutral badges, table row hover); hover state `--bg-elevated-hover`: `#E4EAF3`.
- **Soft Accent Tint (`--bg-accent-soft`):** `#EDF4FD` (Kanban drag-over highlight and subtle active emphasis).
- **Backdrop Scrim (`--bg-scrim`):** `rgba(22, 32, 50, 0.42)` (Modal and mobile drawer backdrop).
- **Video Matte Frame (`--bg-media-matte`):** `#141923` (Dedicated dark frame for 9:16 video players and thumbnail viewports).
- **Subtle Divider (`--border-subtle`):** `#DFE5EE` (Structural card and table row separators).
- **Card Hover Border (`--border-hover`):** `#B8C4D6` (Interactive card hover boundary).
- **Interactive Control Border (`--border-control`):** `#7B899E` (`3.55:1` against `#FFFFFF`, `3.34:1` against `#F7F8FA` for inputs, selects, and secondary buttons); hover state `--border-control-hover`: `#5A6A82`.
- **Primary Text (`--text-primary`):** `#162032` (`16.32:1` on surface, `15.36:1` on canvas).
- **Secondary Text (`--text-secondary`):** `#46546B` (`7.66:1` on surface, `7.21:1` on canvas).
- **Muted Metadata Text (`--text-muted`):** `#5B6980` (`5.56:1` on surface, `5.23:1` on canvas for timestamps, character counts, helper copy).
- **Primary Accent (`--accent-primary`):** `#366BB3` (Soft Studio Blue; `5.37:1` with `#FFFFFF`, `5.05:1` on canvas, `4.85:1` on `#EDF4FD`; used strictly for primary CTAs like "New Content", "Publish Now", active focus rings, and active navigation markers).
- **Primary Accent Hover (`--accent-hover`):** `#2B5999` (`7.02:1` with `#FFFFFF`).
- **Primary Accent Ink (`--accent-ink`):** `#FFFFFF` (`5.37:1` on `#366BB3` for filled primary buttons).

### Semantic Publish & Connection States
Always pair color with an explicit text label and status icon, never color alone:
- **Published / Connected:** Text `#145A41` on tint `#E7F6EF` (`7.33:1`), border `#B7E4D0`, icon `#1B7A57` (`4.74:1` on tint, `5.29:1` on surface).
- **Scheduled / Queued:** Text `#1F4E8C` on tint `#E8F1FC` (`7.29:1`), border `#BDD5F5`, icon `#366BB3` (`4.34:1` on tint, `5.37:1` on surface).
- **Processing / Token Expiring:** Text `#7C4A03` on tint `#FEF5E1` (`6.82:1`), border `#F3D695`, icon `#B4690E` (`3.90:1` on tint, `4.23:1` on surface).
- **Failed / Error / Disconnected:** Text `#991B2B` on tint `#FDECEC` (`7.22:1`), hover `#FAD8DA` (`6.24:1`), border `#F3C0C6`, icon `#C82838` (`4.82:1` on tint, `5.50:1` on surface).
- **Draft / Disabled:** Text `#46546B` on elevated `#EEF2F7` (`6.82:1`), border `#DFE5EE`.

### Platform Identity Accents (Scoped to Platform Chips, Tabs, and Icons Only)
Used strictly to distinguish the 4 target channels at a glance alongside platform names or short labels (`IG`, `YT`, `FB`, `TT`):
- **Instagram Reels:** `#C02674` (`5.57:1` on `#FFFFFF`, `4.95:1` on `#EEF2F7`)
- **YouTube Shorts:** `#CC2936` (`5.33:1` on `#FFFFFF`, `4.74:1` on `#EEF2F7`)
- **Facebook Reels:** `#2864B4` (`5.88:1` on `#FFFFFF`, `5.23:1` on `#EEF2F7`)
- **TikTok:** `#0F766E` (`5.47:1` on `#FFFFFF`, `4.87:1` on `#EEF2F7`)

### Ready-to-Use CSS Tokens (`src/app/globals.css`)
```css
:root {
  --bg-canvas: #F7F8FA;
  --bg-surface: #FFFFFF;
  --bg-elevated: #EEF2F7;
  --bg-elevated-hover: #E4EAF3;
  --bg-accent-soft: #EDF4FD;
  --bg-scrim: rgba(22, 32, 50, 0.42);
  --bg-media-matte: #141923;
  --border-subtle: #DFE5EE;
  --border-hover: #B8C4D6;
  --border-control: #7B899E;
  --border-control-hover: #5A6A82;
  --text-primary: #162032;
  --text-secondary: #46546B;
  --text-muted: #5B6980;
  --accent-primary: #366BB3;
  --accent-hover: #2B5999;
  --accent-ink: #FFFFFF;
  --status-published-fg: #145A41;
  --status-published-bg: #E7F6EF;
  --status-published-border: #B7E4D0;
  --status-published-icon: #1B7A57;
  --status-scheduled-fg: #1F4E8C;
  --status-scheduled-bg: #E8F1FC;
  --status-scheduled-border: #BDD5F5;
  --status-scheduled-icon: #366BB3;
  --status-processing-fg: #7C4A03;
  --status-processing-bg: #FEF5E1;
  --status-processing-border: #F3D695;
  --status-processing-icon: #B4690E;
  --status-failed-fg: #991B2B;
  --status-failed-bg: #FDECEC;
  --status-failed-hover: #FAD8DA;
  --status-failed-border: #F3C0C6;
  --status-failed-icon: #C82838;
  --platform-instagram: #C02674;
  --platform-youtube: #CC2936;
  --platform-facebook: #2864B4;
  --platform-tiktok: #0F766E;
}
```

---

## 3. Component Stylings

- **Border Radius Hierarchy:**
  - Panels, modals, and Kanban columns: `12px`.
  - Cards, video frames, and settings tiles: `10px`.
  - Buttons, inputs, selects, and tabs: `8px`.
  - Status badges and platform chips: `6px` (never pill-shaped everywhere).
- **Cards (`ContentCard`, `PlatformConnectionCard`):** Background `#FFFFFF`, border `1px solid #DFE5EE`, padding `16px`, subtle resting elevation `0 1px 2px rgba(22, 32, 50, 0.05)` to separate crisp white cards from the off-white canvas without heavy drop shadows. Hover shifts background to `#EEF2F7` and border to `#B8C4D6`.
- **Primary & Secondary Buttons:**
  - Primary CTA: `#366BB3` background, `#FFFFFF` semibold text, min height `40px` desktop / `44px` mobile tap target, hover `#2B5999`, active scale `0.99`.
  - Secondary button: `#EEF2F7` background, `#162032` text, `1px solid #7B899E` border, hover `#E4EAF3` and border `#5A6A82`.
  - Destructive action (Delete / Disconnect): `#FDECEC` background, `#991B2B` text, `1px solid #C82838` border, hover `#FAD8DA`.
- **Inputs & Textareas (Hook, Script, Caption):** Background `#FFFFFF`, border `1px solid #7B899E`, padding `10px 12px`, visible `<label>` above every control. Focus ring: `2px solid #366BB3` with `2px` offset.
- **9:16 Video Preview & R2 Uploader:** Fixed `aspect-ratio: 9 / 16` container (`max-height: 460px`) with `#141923` (`--bg-media-matte`) matte frame and `1px solid #DFE5EE` border so layout never shifts while loading (`CLS = 0`) and vertical footage stays color-accurate. Direct upload displays a solid `#366BB3` linear progress bar with percentage and byte count in `IBM Plex Mono`.
- **Tables (`/list`):** Header row `#EEF2F7` / `#FFFFFF` with `12px` semibold `#46546B` labels. Body rows have `border-bottom: 1px solid #DFE5EE`; hover changes row background to `#EEF2F7`. Columns prioritize creator decisions: Title & Stage, Target Platforms & Status, Scheduled/Published Time, Live Links, Manual Metrics (`Views`, `Likes`, `Comments`, `Shares`).
- **Alerts & Publish Error Panels:** Background `#FDECEC`, text `#991B2B`, `1px solid #F3C0C6`, left border `3px solid #C82838` (used strictly to signal real errors like failed API uploads or expired tokens), paired with a direct 1-click "Retry" or "Reconnect" button.
- **Platform Status Pills:** Compact `6px`-radius chips containing platform mark + short name + status word (`IG Scheduled`, `YT Published`, `TT Draft`, `FB Failed`). Never rely on a colored dot alone.
- **Icons:** Custom clean vector marks for Instagram, YouTube Shorts, Facebook, and TikTok; uniform `1.75px` stroke icons (`lucide-react`) strictly for workflow actions (upload, calendar, board, list, retry, external link, play, settings). Never use sparkle, magic, robot, or emoji decorations.
- **Interaction & Focus Affordances:** Base CSS sets `cursor: pointer` on enabled interactive elements and `cursor: not-allowed` on disabled controls. Every keyboard-focusable element displays a visible `2px solid #366BB3` `:focus-visible` outline.

---

## 4. Typography

Loaded via `next/font/google` in `src/app/layout.tsx` (replacing starter Geist defaults with an intentional studio pairing):

- **UI & Editorial Sans:** `Plus Jakarta Sans` (weights `400`, `500`, `600`, `700`)
  - *Why:* Warm geometric proportions keep script text, captions, and dense Kanban titles legible across long editing sessions without feeling sterile or generic.
  - **Page Title (`h1`):** `24px`, `600` (SemiBold), line-height `1.25`, tracking `-0.02em`.
  - **Section / Column Heading (`h2`):** `16px`, `600` (SemiBold), line-height `1.35`.
  - **Card Title (`h3`):** `15px`, `600` (SemiBold), line-height `1.4`.
  - **Body / Script / Caption Text:** `14px`, `400` (Regular), line-height `1.6` (generous line-height for reading scripts and multi-line captions).
  - **UI Labels & Table Headers:** `12px`, `500` (Medium), line-height `1.3` (sentence case or Title Case; avoid wide-tracked all-caps).
- **Tabular Technical Mono:** `IBM Plex Mono` (weights `400`, `500`, `600`) with `font-variant-numeric: tabular-nums`
  - *Why:* Broadcast rundown precision for numbers that must align vertically.
  - **Use strictly for:** Video duration (`00:48`), file size (`84.2 MB`), scheduled timestamps (`2026-12-14 19:00`), caption character counters (`184 / 2200`), execution IDs, and manual KPI metrics (`12,450`).
  - **Never use for:** Page titles, marketing headlines, or decorative terminal aesthetics.

---

## 5. Layout Principles

- **Spacing Scale:** Multiples of `4px` and `8px` (`4`, `8`, `12`, `16`, `24`, `32`). Section gaps use `24px` or `32px`; internal card padding uses `16px` (`20px` on primary editor panels).
- **App Shell (`src/components/layout/AppShell.tsx`):**
  - **Desktop (`>= 1024px`):** Collapsible left navigation rail (`224px` expanded, `64px` collapsed via a real `aria-expanded` toggle button) containing only real destinations: **Board** (`/board`), **Calendar** (`/calendar`), **Content** (`/content`), **Library** (`/list`), and **Connections** (`/settings`), plus the primary **New Content** button and owner sign-out footer. Active destination is marked by both a left `#366BB3` indicator bar and `#EEF2F7` fill + semibold weight (preserved when collapsed to icons).
  - **Mobile (`< 1024px`):** Sticky top header (`56px`) with menu trigger opening a slide-over drawer (Escape to close, returns focus to trigger) and quick **New Content** button. All touch targets `>= 44px`.
- **View-Specific Compositions:**
  - **Kanban Board (`/board`):** Horizontal scrolling 6-column pipeline (`Idea`, `Scripting`, `Filming`, `Editing`, `Ready`, `Posted`), each column `280px-300px` wide with sticky stage header + real count badge. Cards support both drag-and-drop and an accessible stage `<select>` control.
  - **Split Single-Piece Editor (`/content/[id]`):** 12-column desktop layout (`5` columns left for Title, Stage, Tags, Hook/Script, and 9:16 Direct R2 Video Uploader/Preview; `7` columns right for per-platform tabs `Instagram`, `YouTube Shorts`, `Facebook`, `TikTok`, schedule controls, Publish Now/Retry, manual metrics panel, and publish log history). Stacks vertically on tablet/mobile with sticky save bar.
  - **Calendar (`/calendar`):** Top toolbar with `Month | Week` segmented control, `Prev / Today / Next` navigation, and timezone indicator; 7-column schedule grid showing platform-colored chips with time + status.
  - **Channel Content Hub (`/content`):**
    - **4-Card KPI Strip:** Real-data summary cards (`Published`, `Scheduled`, `Total Views`, `Total Engagement` with comments sub-readout) rendered in `IBM Plex Mono` `tabular-nums`.
    - **Sync Status Bar:** Per-channel status chips (`IG`, `YT`, `FB`, `TT`) with last synced time, non-blocking scope/error banners linking to `/settings`, and primary `Sync Channels` button.
    - **Filter & Sort Bar:** Search input, status select, source select (`All`, `App-managed`, `Native app`), platform select, and sort select.
    - **Expandable Desktop Table (`>= md`):** App-managed rows include an accessible chevron toggle (`aria-expanded`) and expand into a nested breakdown panel (`--bg-canvas` surface with `3px solid var(--accent-primary)` left accent bar) showing per-platform status, timestamp, views, likes, comments, shares, engagement, metrics source (`Synced` / `Manual`), live URL, and editor link. External/native rows are non-expandable and display a neutral remark badge (`Posted via <Platform> app`) plus a `Link` action.
    - **Mobile Card List (`< md`):** Touch-friendly cards (`>= 44px` tap targets) preserving expand/collapse for app-managed items and native remark badges for external items.
  - **Filterable Library (`/list`):** Compact filter bar (search input, platform select, stage select, publish status select, tag select) directly above a full-width data table with horizontal scroll wrapper on small screens.
  - **Connections (`/settings`):** 2-column desktop / 1-column mobile grid of 4 platform cards showing env configuration checklist (`Configured` vs missing variable names), connected handle/channel, token expiry timestamp, and Connect / Reconnect / Disconnect controls.
  - **Owner Sign-In (`/login`):** Single centered `#FFFFFF` card (`max-width: 400px`) on `#F7F8FA` canvas with clear email/password form and owner-gate error feedback.
- **Mandatory State Coverage:** Every data view ships purposeful Empty (explains why + primary CTA), Loading (layout-matched Suspense skeleton naming what is loading), Error (explains what failed + Retry CTA), and Degraded (unconfigured platform env checklist without blocking other channels) states.

---

## 6. Do's and Don'ts

- **Do:** Frame every uploaded video and thumbnail in a fixed `9:16` dark matte container with intrinsic dimensions so the editor never jumps during media load.
- **Do:** Pair every platform color and status color with readable text labels and icons, keeping contrast `>= 4.5:1` for text and `>= 3.0:1` for controls.
- **Do:** Display scheduled and published timestamps in the user's local browser timezone (clearly labeled) while persisting UTC `timestamptz` in Postgres.
- **Do:** Keep every view focused on real creator actions (move stage, upload clip, tailor caption, schedule, publish, retry, log metrics) with zero fabricated stats or filler cards.
- **Do:** Provide keyboard-accessible alternatives for drag-and-drop stage changes, Escape-closable modals/drawers, and visible `:focus-visible` outlines.
- **Don't:** Use purple-to-blue gradients, glassmorphism blur stacks, heavy floating shadows on every card, glowing borders, or background blueprint grids.
- **Don't:** Use decorative emojis, sparkle/magic/robot icons, or capsule buzzword badges ("AI Powered", "Next Gen", "Seamless") anywhere in the UI.
- **Don't:** Invent placeholder stat rows, fake activity feeds, or realistic fake form inputs (`John Doe`); use honest empty states and explicit field hints.
- **Don't:** Put dead links in navigation or unbuilt buttons in toolbars; every rendered control must execute a real action.
- **Don't:** Use em dashes in UI copy or helper text; use commas, colons, periods, or parentheses instead.
