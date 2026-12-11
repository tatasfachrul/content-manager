# DESIGN.md - Short-Form Content Manager

## 1. Visual Theme & Atmosphere
The interface should feel like a **personal video production control room**: focused, tactile, and built for daily creator workflows across Instagram Reels, YouTube Shorts, Facebook Reels, and TikTok. It should never feel like a generic SaaS marketing site, a noisy social feed, or a gamified tracker.

- **Theme Choice (Dark Studio Default):** Short-form creators spend long sessions watching 9:16 vertical footage, checking frame thumbnails, and tuning captions. A deep warm-charcoal canvas (`#111214`) minimizes screen glare and keeps full-color vertical video previews visually accurate, matching non-linear video editors and broadcast monitors.
- **Liveliness Dials (Intentional Baseline):**
  - **ENERGY: 2 (Balanced)** - Clear primary actions and crisp contrast without decorative glows or visual noise.
  - **RHYTHM: 2 (Structured with View-Specific Layouts)** - Each route adapts to the job it performs (6-column Kanban pipeline, calendar schedule grid, dense library table, asymmetric 9:16 split studio editor, connection cards).
  - **MOTION: 1 (Functional Feedback Only)** - Subtle state transitions (`120ms-180ms ease-out`) on hover, focus, drag-and-drop placement, upload progress bars, and tab switches. No looping pulses, bounces, or ambient animations. All non-essential transitions disable under `prefers-reduced-motion: reduce`.

---

## 2. Color Palette

All text and interactive color pairings are verified against WCAG 2.2 AA (`>= 4.5:1` for normal text, `>= 3.0:1` for interactive boundaries and large text).

### Core Neutrals & Deliberate Accent
- **Canvas Background (`--bg-canvas`):** `#111214` (Warm charcoal studio base; prevents harsh pure-black halation).
- **Primary Surface / Cards (`--bg-surface`):** `#191B1F` (Kanban cards, editor panels, table container, settings cards).
- **Elevated / Hover Surface (`--bg-elevated`):** `#22252B` (Row hover, active navigation item, input wells, popover panels).
- **Subtle Divider (`--border-subtle`):** `#2B2F38` (Structural card and table row separators).
- **Interactive Control Border (`--border-control`):** `#687082` (`3.47:1` against `#191B1F` for inputs, selects, and secondary buttons).
- **Primary Text (`--text-primary`):** `#F4F5F7` (`17.18:1` on canvas, `15.81:1` on surface).
- **Secondary Text (`--text-secondary`):** `#A7AEBC` (`7.74:1` on surface, `6.89:1` on elevated).
- **Muted Metadata Text (`--text-muted`):** `#949CAB` (`6.24:1` on surface for timestamps, character counts, helper copy).
- **Primary Accent (`--accent-primary`):** `#F5A524` (Broadcast Tally Amber, inspired by studio monitor indicators; used strictly for primary CTAs like "New Content", "Publish Now", active focus rings, and active navigation markers).
- **Primary Accent Ink (`--accent-ink`):** `#111214` (`9.18:1` on `#F5A524` for filled primary buttons).

### Semantic Publish & Connection States
Always pair color with an explicit text label and status icon, never color alone:
- **Published / Connected:** Text `#6EE7B7` on tint `#102820` (`10.23:1`), icon `#34D399` (`8.97:1` on surface).
- **Scheduled / Queued:** Text `#93C5FD` on tint `#132238` (`8.87:1`), icon `#60A5FA` (`6.78:1` on surface).
- **Processing / Token Expiring:** Text `#FCD34D` on tint `#2B200B` (`11.08:1`), icon `#F5A524` (`8.45:1` on surface).
- **Failed / Error / Disconnected:** Text `#FCA5A5` on tint `#331518` (`8.77:1`), icon `#F87171` (`6.23:1` on surface).
- **Draft / Disabled:** Text `#A7AEBC` on surface `#22252B` (`6.89:1`).

### Platform Identity Accents (Scoped to Platform Chips, Tabs, and Icons Only)
Used strictly to distinguish the 4 target channels at a glance alongside platform names or short labels (`IG`, `YT`, `FB`, `TT`):
- **Instagram Reels:** `#F472B6` (`6.51:1` on `#191B1F`)
- **YouTube Shorts:** `#FF6B6B` (`6.21:1` on `#191B1F`)
- **Facebook Reels:** `#60A5FA` (`6.78:1` on `#191B1F`)
- **TikTok:** `#2DD4BF` (`9.26:1` on `#191B1F`)

### Ready-to-Use CSS Tokens (`src/app/globals.css`)
```css
:root {
  --bg-canvas: #111214;
  --bg-surface: #191B1F;
  --bg-elevated: #22252B;
  --border-subtle: #2B2F38;
  --border-control: #687082;
  --text-primary: #F4F5F7;
  --text-secondary: #A7AEBC;
  --text-muted: #949CAB;
  --accent-primary: #F5A524;
  --accent-hover: #FFB743;
  --accent-ink: #111214;
  --status-published-fg: #6EE7B7;
  --status-published-bg: #102820;
  --status-scheduled-fg: #93C5FD;
  --status-scheduled-bg: #132238;
  --status-processing-fg: #FCD34D;
  --status-processing-bg: #2B200B;
  --status-failed-fg: #FCA5A5;
  --status-failed-bg: #331518;
  --platform-instagram: #F472B6;
  --platform-youtube: #FF6B6B;
  --platform-facebook: #60A5FA;
  --platform-tiktok: #2DD4BF;
}
```

---

## 3. Component Stylings

- **Border Radius Hierarchy:**
  - Panels, modals, and Kanban columns: `12px`.
  - Cards, video frames, and settings tiles: `10px`.
  - Buttons, inputs, selects, and tabs: `8px`.
  - Status badges and platform chips: `6px` (never pill-shaped everywhere).
- **Cards (`ContentCard`, `PlatformConnectionCard`):** Background `#191B1F`, border `1px solid #2B2F38`, padding `16px`, flat elevation on canvas (no decorative drop shadow). Hover shifts background to `#22252B` and border to `#434957`.
- **Primary & Secondary Buttons:**
  - Primary CTA: `#F5A524` background, `#111214` semibold text, min height `40px` desktop / `44px` mobile tap target, hover `#FFB743`, active scale `0.99`.
  - Secondary button: `#22252B` background, `#F4F5F7` text, `1px solid #687082` border.
  - Destructive action (Delete / Disconnect): `#331518` background, `#FCA5A5` text, `1px solid #F87171` border.
- **Inputs & Textareas (Hook, Script, Caption):** Background `#111214`, border `1px solid #687082`, padding `10px 12px`, visible `<label>` above every control. Focus ring: `2px solid #F5A524` with `2px` offset.
- **9:16 Video Preview & R2 Uploader:** Fixed `aspect-ratio: 9 / 16` container (`max-height: 460px`) with `#0B0C0E` matte frame and `1px solid #2B2F38` border so layout never shifts while loading (`CLS = 0`). Direct upload displays a solid `#F5A524` linear progress bar with percentage and byte count in `IBM Plex Mono`.
- **Tables (`/list`):** Header row `#191B1F` with `12px` semibold `#A7AEBC` labels. Body rows have `border-bottom: 1px solid #2B2F38`; hover changes row background to `#22252B`. Columns prioritize creator decisions: Title & Stage, Target Platforms & Status, Scheduled/Published Time, Live Links, Manual Metrics (`Views`, `Likes`, `Comments`, `Shares`).
- **Alerts & Publish Error Panels:** Background `#331518`, text `#FCA5A5`, `1px solid #5C2329`, left border `3px solid #F87171` (used strictly to signal real errors like failed API uploads or expired tokens), paired with a direct 1-click "Retry" or "Reconnect" button.
- **Platform Status Pills:** Compact `6px`-radius chips containing platform mark + short name + status word (`IG Scheduled`, `YT Published`, `TT Draft`, `FB Failed`). Never rely on a colored dot alone.
- **Icons:** Custom clean vector marks for Instagram, YouTube Shorts, Facebook, and TikTok; uniform `1.75px` stroke icons (`lucide-react`) strictly for workflow actions (upload, calendar, board, list, retry, external link, play, settings). Never use sparkle, magic, robot, or emoji decorations.
- **Interaction & Focus Affordances:** Base CSS sets `cursor: pointer` on enabled interactive elements and `cursor: not-allowed` on disabled controls. Every keyboard-focusable element displays a visible `2px solid #F5A524` `:focus-visible` outline.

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
  - **Desktop (`>= 1024px`):** Collapsible left navigation rail (`224px` expanded, `64px` collapsed via a real `aria-expanded` toggle button) containing only real destinations: **Board** (`/board`), **Calendar** (`/calendar`), **Library** (`/list`), and **Connections** (`/settings`), plus the primary **New Content** button and owner sign-out footer. Active destination is marked by both a left `#F5A524` indicator bar and `#22252B` fill + semibold weight (preserved when collapsed to icons).
  - **Mobile (`< 1024px`):** Sticky top header (`56px`) with menu trigger opening a slide-over drawer (Escape to close, returns focus to trigger) and quick **New Content** button. All touch targets `>= 44px`.
- **View-Specific Compositions:**
  - **Kanban Board (`/board`):** Horizontal scrolling 6-column pipeline (`Idea`, `Scripting`, `Filming`, `Editing`, `Ready`, `Posted`), each column `280px-300px` wide with sticky stage header + real count badge. Cards support both drag-and-drop and an accessible stage `<select>` control.
  - **Split Single-Piece Editor (`/content/[id]`):** 12-column desktop layout (`5` columns left for Title, Stage, Tags, Hook/Script, and 9:16 Direct R2 Video Uploader/Preview; `7` columns right for per-platform tabs `Instagram`, `YouTube Shorts`, `Facebook`, `TikTok`, schedule controls, Publish Now/Retry, manual metrics panel, and publish log history). Stacks vertically on tablet/mobile with sticky save bar.
  - **Calendar (`/calendar`):** Top toolbar with `Month | Week` segmented control, `Prev / Today / Next` navigation, and timezone indicator; 7-column schedule grid showing platform-colored chips with time + status.
  - **Filterable Library (`/list`):** Compact filter bar (search input, platform select, stage select, publish status select, tag select) directly above a full-width data table with horizontal scroll wrapper on small screens.
  - **Connections (`/settings`):** 2-column desktop / 1-column mobile grid of 4 platform cards showing env configuration checklist (`Configured` vs missing variable names), connected handle/channel, token expiry timestamp, and Connect / Reconnect / Disconnect controls.
  - **Owner Sign-In (`/login`):** Single centered `#191B1F` card (`max-width: 400px`) on `#111214` canvas with clear email/password form and owner-gate error feedback.
- **Mandatory State Coverage:** Every data view ships purposeful Empty (explains why + primary CTA), Loading (layout-matched Suspense skeleton naming what is loading), Error (explains what failed + Retry CTA), and Degraded (unconfigured platform env checklist without blocking other channels) states.

---

## 6. Do's and Don'ts

- **Do:** Frame every uploaded video and thumbnail in a fixed `9:16` matte container with intrinsic dimensions so the editor never jumps during media load.
- **Do:** Pair every platform color and status color with readable text labels and icons, keeping contrast `>= 4.5:1` for text and `>= 3.0:1` for controls.
- **Do:** Display scheduled and published timestamps in the user's local browser timezone (clearly labeled) while persisting UTC `timestamptz` in Postgres.
- **Do:** Keep every view focused on real creator actions (move stage, upload clip, tailor caption, schedule, publish, retry, log metrics) with zero fabricated stats or filler cards.
- **Do:** Provide keyboard-accessible alternatives for drag-and-drop stage changes, Escape-closable modals/drawers, and visible `:focus-visible` outlines.
- **Don't:** Use purple-to-blue gradients, glassmorphism blur stacks, floating shadows on every card, glowing borders, or background blueprint grids.
- **Don't:** Use decorative emojis, sparkle/magic/robot icons, or capsule buzzword badges ("AI Powered", "Next Gen", "Seamless") anywhere in the UI.
- **Don't:** Invent placeholder stat rows, fake activity feeds, or realistic fake form inputs (`John Doe`); use honest empty states and explicit field hints.
- **Don't:** Put dead links in navigation or unbuilt buttons in toolbars; every rendered control must execute a real action.
- **Don't:** Use em dashes (`—`) in UI copy or helper text; use commas, colons, periods, or parentheses instead.
