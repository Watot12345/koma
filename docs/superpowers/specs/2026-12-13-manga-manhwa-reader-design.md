# Koma — Personal Manga & Manhwa Reader (Foundation Spec & PRD)

**Date:** 2026-12-13  
**Status:** Draft (pending user approval)  
**Proposed Brand Name:** **Koma** *(Japanese for "comic panel" — short, modern, fits both manga and manhwa; easy to rename before build)*

---

## 1. Context & Vision

Modern manga and manhwa readers force a trade-off: official platforms split titles across siloed apps with coin walls, aggregator sites clutter reading with ads and broken layouts, and local archive readers eat gigabytes of disk space.

**Koma** is a personal-only, self-hosted web application that streams series metadata, cover art, and chapter pages on demand from external sources through a pluggable adapter layer. Your machine stores **zero chapter images**—only a tiny local SQLite database for your library, per-chapter read history, exact scroll/page progress, and preferences.

### UX Inspirations
- **WEBTOON:** Gapless, thumb-friendly vertical long-strip scrolling for manhwa/webtoons.
- **Comick:** Sleek dark-mode-first streaming aesthetic, fast transitions, and exact chapter/scroll-position history.
- **MangaDex:** Clean search and tag/status filtering, library status tracking (`Reading`, `Plan to Read`, `Completed`, `On Hold`, `Dropped`), and flexible reader modes.
- **Suwayomi (Tachiyomi/Mihon):** Zero-bloat personal library utility and power-user reader controls (reading direction, fit modes, max width).

---

## 2. Product Requirements Document (PRD)

### Target User
Single personal user reading manga (paged, RTL) and manhwa/webtoons (vertical long-strip, LTR) across desktop and mobile browsers on a local machine or LAN.

### Functional Requirements
- **FR-1 (External Source Discovery):** Browse popular/recent series and search by title, content type (`manhwa`, `manga`, `manhua`), and status from registered external sources, shipping with the official free **MangaDex API (`api.mangadex.org`)** out of the box.
- **FR-2 (Pluggable Source Adapters):** All external API calls pass through a normalized `SourceAdapter` interface and `SourceRegistry` so additional sources can be added later without changing UI code.
- **FR-3 (On-Demand Image Streaming):** Cover art and chapter pages stream through an allowlist-validated backend proxy (`/api/proxy/image`) with HTTP cache headers and **zero disk persistence**.
- **FR-4 (Personal Library & Bookmarks):** Add/remove series to a personal library with statuses (`reading`, `plan_to_read`, `completed`, `on_hold`, `dropped`) and filter by status. *(Saving to Library serves as bookmarking in v1.)*
- **FR-5 (Continue Reading & Progress Sync):** Automatically persist exact `chapterId`, `pageIndex`, and `scrollRatio` for any series opened (even if not yet in Library) and display a **Continue Reading** strip sorted by most recent activity.
- **FR-6 (Per-Chapter Read Tracking):** Store read chapters individually in SQLite; auto-mark read on reaching chapter end (last page or `scrollRatio >= 0.9`) and support manual mark-read/unread toggles.
- **FR-7 (Dual-Format Reader):**
  - **Long-Strip (Vertical):** Gapless vertical panels, configurable max-width, scroll progress indicator, and `scrollend` progress persistence.
  - **Single Page & Double Page:** RTL/LTR direction, fit-width/fit-height/original scaling, tap/click zones, and keyboard shortcuts (`ArrowLeft`, `ArrowRight`, `Space`, `J`, `K`).
  - **Auto-Detection:** Global `readingMode: 'auto'` and `direction: 'auto'` resolve `manhwa`/`manhua` -> `long-strip` (`ltr`) and `manga`/`unknown` -> `single-page` (`rtl`), overridable globally in Reader Settings.
- **FR-8 (Reader Overlays & Preferences):** Native `<dialog closedby="any">` modals for Reader Settings (mode, direction, fit, max width, theme `System`/`Light`/`Dark`, language, content ratings) and Chapter List quick-jump.

### Non-Functional Requirements
- **NFR-1 (Performance):** Smooth 60fps scrolling on 80+ panel manhwa chapters via `content-visibility: auto` + `contain-intrinsic-size`, `fetchpriority="high"` on top 1–2 LCP images, and `scrollend` progress writes.
- **NFR-2 (Storage Footprint):** Zero downloaded chapter images on disk; SQLite database remains in KB–low MB range.
- **NFR-3 (Security / SSRF):** `/api/proxy/image` strictly allows `https:` URLs matching the active adapter's `allowedImageHosts`, blocking HTTP, userinfo credentials, private IPs, and lookalike domains with `403`.
- **NFR-4 (Production Data Integrity):** Zero static/mock/hardcoded series, chapters, or demo seed rows in `src/`. Fresh SQLite initializes empty and renders clean empty-state UI.
- **NFR-5 (Accessibility):** Keyboard-navigable UI, accessible dialog focus trapping + Escape/backdrop dismissal, WCAG AA contrast in both Light and Dark schemes, and `prefers-reduced-motion` support.
- **NFR-6 (Resilience):** Graceful handling of MangaDex `429` rate limits, failed individual chapter panel loads (per-panel Retry button), oneshots (`chapter: null`), and rapid chapter switching (`AbortController`).

### Non-Goals & Anti-Goals
- **Non-Goals:** Multi-user auth/accounts, social comments/ratings, offline CBZ downloads (v1), scraping Cloudflare-protected pirate sites, native mobile binaries.
- **Anti-Goals:** Shipping fake/demo catalog data, coupling React components to raw MangaDex JSON, or writing to SQLite on every `scroll` frame.

---

## 3. Brand Identity & Logo Specification

### Brand Personality
**Clean, editorial, ink-sharp, zero-distraction.** Inspired by Comick's dark-first polish and Japanese/Korean comic paneling—the chrome steps back so the artwork owns the screen.

### Proposed Identity *(Architect Call — Rename Anytime)*
- **Name:** **Koma**
- **Tagline:** *Your panels. Streamed clean.*
- **Logo Mark (`BrandLogo` + `public/favicon.svg`):**
  - Minimalist geometric **asymmetrical comic-panel grid** (3 crisp panels forming an implied "K" / page-flow silhouette inside a rounded square frame) rendered as an inline scalable SVG (`currentColor` + brand accent fill so it adapts cleanly to Light and Dark modes).
  - Paired with a clean geometric sans wordmark (`KOMA` or `Koma`) in the compact navigation bar.
  - Shipped as `public/favicon.svg` (linked in `index.html` with `<title>Koma — Manga & Manhwa Reader</title>` and theme-color metadata) plus a reusable `BrandLogo` React component (`icon` and `wordmark` variants).
- **Color Palette (via CSS `light-dark()` tokens):**
  - **Dark-first canvas:** Deep ink charcoal (`#0e0f13` surface, `#161820` elevated card, `#f3f4f6` primary text, `#9ca3af` muted text).
  - **Light canvas:** Warm paper white (`#faf9f6` surface, `#ffffff` elevated card, `#14151a` primary text, `#52525b` muted text).
  - **Brand Accent:** Vibrant crimson-vermilion (`#ef4444` / `#dc2626` — nods to manga ink stamps and WEBTOON/Comick energy) with high-contrast text pairing, plus semantic badges for `Manhwa` (teal/emerald) and `Manga` (indigo/amber).
- **Typography:** Clean system geometric sans stack (`Inter`, `Plus Jakarta Sans`, system-ui) with tabular numerals (`font-variant-numeric: tabular-nums`) for chapter numbers and page counters.

---

## 4. System Architecture & Data Flow

```mermaid
flowchart LR
    Browser["React + Vite SPA\n(Library, Browse, Detail, Reader)"]
    API["Hono API Server\n(/api/*)"]
    Registry["SourceRegistry\n(Pluggable SourceAdapter)"]
    MD["MangaDexAdapter\n(api.mangadex.org)"]
    Proxy["Allowlist Image Proxy\n(/api/proxy/image)"]
    DB[("Local SQLite\n(better-sqlite3, WAL)\nlibrary, progress,\nread_chapters, prefs")]
    ExtAPI["External API\n(MangaDex REST v5)"]
    ExtCDN["External Image CDN\n(uploads.mangadex.org,\n*.mangadex.network)"]

    Browser -- "JSON (/api/sources, /library, /progress, /read-chapters, /preferences)" --> API
    Browser -- "<img> stream (/api/proxy/image)" --> Proxy
    API --> Registry --> MD --> ExtAPI
    API --> DB
    Proxy -- "Validate HTTPS + allowlist,\nstream bytes (no disk writes)" --> ExtCDN
```

### Architectural Boundaries
- `src/shared/`: Pure domain types and `resolveReaderSettings` shared across server and client.
- `src/server/db/`: SQLite schema bootstrap (empty on cold start) and `LibraryRepository`.
- `src/server/sources/`: `SourceAdapter` contract, `SourceRegistry`, and `MangaDexAdapter` (injectable `fetchFn`).
- `src/server/proxy/`: Strict URL/host allowlist validator and streaming image proxy.
- `src/server/app.ts`: Hono HTTP routes + validation; serves built static SPA in production.
- `src/client/`: Modern vanilla CSS design tokens, web-platform primitive hooks/components, typed `apiClient`, and 4 focused pages.

---

## 5. UI/UX Structure & Screen Flows

### Sitemap & Navigation
Persistent top header is deliberately compact (left: **Koma** logo -> `/`; center/left: `Library`, `Browse`; right: `Settings` icon button opening `<ModalDialog>`). On `/read/...`, the site header is replaced by a collapsible floating reader toolbar so 100% of the viewport belongs to the artwork.

| Route | View | Key Layout & Interactions |
|---|---|---|
| `/` | **Library & Continue Reading** | Top horizontal **Continue Reading** strip (all recently read series with chapter badge + resume link) -> Status filter tabs (`All`, `Reading`, `Plan to Read`, `Completed`, `On Hold`, `Dropped`) -> Responsive cover grid. Empty state shows Koma mark + direct `"Explore Browse"` CTA. |
| `/browse` | **Discover & Search** | Sticky filter bar (Source selector, search input, Content-Type pills: `All` / `Manhwa` / `Manga`, Status filter) -> Responsive cover grid (top 2 cards `fetchpriority="high"`, rest `loading="lazy"`) -> Pagination controls + explicit error/retry banner. |
| `/series/:sourceId/:seriesId` | **Series Detail** | Hero header (cover `fetchpriority="high"`, title, contentType badge, authors/artists, tags, collapsible synopsis, Add-to-Library / status `<select>`, primary `Start Reading` / `Continue Ch. X` button) -> Sortable chapter list (asc/desc) with scanlation group, language, per-chapter read/current indicator, and manual read/unread toggle. |
| `/read/:sourceId/:seriesId/:chapterId` | **Dual-Format Reader** | Top thin scroll progress bar + collapsible floating toolbar (back to series, chapter title, Chapter Picker button, Settings button) -> Long-Strip gapless panel stack OR Single/Double-Page RTL/LTR canvas -> End-of-chapter Previous/Next Chapter bar -> `<ModalDialog>` overlays for Settings and Chapter List. |

### Universal UI States (Required on Every Async View)
- **Loading:** Clean structural skeleton placeholders reserving card/hero space to prevent layout shift (CLS).
- **Empty:** Clear explanation + next action (e.g., `"Your library is empty"` -> button to `/browse`; `"No chapters found in English"` -> hint to change language in Settings).
- **Error / Rate-Limited:** Non-blocking inline alert distinguishing network/429 rate-limit errors with a **Retry** button.

---

## 6. UX Gaps & Mitigations

Real-world manga/manhwa reading apps frequently fail on these 8 edge cases. Koma explicitly addresses every one:

| # | UX Gap | Mitigation in Koma |
|---|---|---|
| 1 | **Single broken/timed-out panel in a 60-panel manhwa chapter** | Each chapter panel tracks its own load error state and renders an inline **"Failed to load panel — Retry"** button (cache-busting reload) without reloading the whole chapter. |
| 2 | **Scroll jumps & sluggishness on 80+ tall panels** | Apply `content-visibility: auto` + `contain-intrinsic-size: auto none auto 1200px` on below-the-fold panels (`index >= 2`), and save progress only on `scrollend` (never per-frame). |
| 3 | **Manga vs. Manhwa reading direction confusion** | `readingMode: 'auto'` and `direction: 'auto'` automatically open manhwa/manhua in **Long-Strip (LTR)** and manga in **Single-Page (RTL)**, with a subtle indicator in Reader Settings. |
| 4 | **Oneshots (`chapter: null`) & multi-group duplicate chapters** | Preserve `chapterNumber: null` as `"Oneshot"`, track read state by `chapterId` (not chapter number), and display `scanlationGroup` on every chapter row so users can pick their preferred translation. |
| 5 | **MangaDex `429 Too Many Requests` rate limiting** | Backend forwards structured `429` + `Retry-After` info cleanly; UI shows a friendly `"Source is busy — retry in a moment"` banner instead of a cryptic crash. |
| 6 | **Rapid chapter switching flashing stale pages** | Every `/pages` fetch uses an `AbortController` tied to `(sourceId, chapterId)` so stale responses are aborted/ignored. |
| 7 | **Desktop vs. mobile ergonomics in the reader** | Support both desktop keyboard shortcuts (`ArrowLeft`, `ArrowRight`, `Space`, `J`, `K`) and mobile tap-to-toggle toolbar / edge tap zones in paged mode. |
| 8 | **Theme flash (FOUC) & Safari compatibility** | Inline synchronous `<script>` sets `<meta name="color-scheme">` before first paint; explicit JS fallbacks guard `scrollend`, `<dialog closedby="any">`, and `animation-timeline: scroll()`. |

---

## 7. Approaches Considered

### Approach A: Vite + React (TypeScript) + Hono (Node) + SQLite *(Selected)*
- Single TypeScript repo (`src/server` + `src/client`). Dev proxies `/api` from Vite to Hono; production serves both from Hono on one port. Instant HMR, zero SSR/hydration overhead for an image-heavy reader, fast Vitest TDD loops.

### Approach B: Next.js (App Router) Full-Stack + SQLite
- Single process with built-in SSR, but RSC/caching rules add friction to a purely personal, client-interactive reader and slow down TDD cycles.

### Approach C: Custom Web UI on Top of Suwayomi-Server
- Instant access to third-party Tachiyomi/Mihon extensions, but requires running/maintaining a separate Java/Docker server and cedes ownership of the backend and data model.

---

## 8. Foundation Skills & Engineering Guardrails

Before and during execution, every task adheres to these foundational practices:
1. **`test-driven-development` (Superpowers):** Strict Red-Green-Refactor (`NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST`). Real in-memory SQLite (`:memory:`), real Hono `app.request(...)`, Vitest + React Testing Library.
2. **`modern-web-guidance`:** Verified rules from `defer-rendering-heavy-content`, `defer-work-until-scroll-ends`, `optimize-image-priority`, `light-dismiss-a-dialog`, `dark-mode-toggle`, and `scroll-progress-indicator` (including all Baseline fallbacks).
3. **Production Data Integrity:** Zero static/mock/hardcoded data in `src/`; all fixtures live strictly in `tests/`.
4. **`verification-before-completion` & `requesting-code-review`:** Fresh test/typecheck/build command output before any completion claim; per-task and whole-branch review.
5. **`systematic-debugging`:** Root-cause investigation before any bug fix.

---

## 9. Normalized Domain Models, API Routes, & Builder Boundaries

### Normalized Domain Models (`src/shared/types.ts`)
- `SeriesSummary`: `{ sourceId, id, title, coverUrl, status, contentType ('manga' | 'manhwa' | 'manhua' | 'unknown'), tags, year }`
- `SeriesDetail`: extends `SeriesSummary` with `{ description, authors, artists, altTitles }`
- `ChapterSummary`: `{ id, sourceId, seriesId, chapterNumber, volume, title, language, scanlationGroup, publishedAt, pageCount }`
- `ChapterPages`: `{ chapterId, sourceId, pages: Array<{ index: number, imageUrl: string }> }`
- `LibraryEntry`: `{ sourceId, seriesId, title, coverUrl, contentType, status ('reading' | 'plan_to_read' | 'completed' | 'on_hold' | 'dropped'), addedAt, updatedAt }`
- `ReadingProgress`: `{ sourceId, seriesId, seriesTitle, coverUrl, contentType, chapterId, chapterNumber, pageIndex, scrollRatio, updatedAt }`
- `ReadChapter`: `{ sourceId, seriesId, chapterId, readAt }`
- `ReaderPreferences`: `{ readingMode ('auto' | 'long-strip' | 'single-page' | 'double-page'), direction ('auto' | 'ltr' | 'rtl'), fitMode ('width' | 'height' | 'original'), maxWidthPx, preferredLanguage, contentRatings }`

### Backend API Routes (Hono, `src/server`)
- `GET /api/sources`
- `GET /api/sources/:sourceId/search?q=&tags=&status=&contentType=&offset=&limit=`
- `GET /api/sources/:sourceId/series/:seriesId`
- `GET /api/sources/:sourceId/series/:seriesId/chapters?lang=&order=&offset=&limit=`
- `GET /api/sources/:sourceId/chapters/:chapterId/pages`
- `GET /api/proxy/image?source=&url=`
- `GET /api/library` | `POST /api/library` | `PATCH /api/library/:sourceId/:seriesId` | `DELETE /api/library/:sourceId/:seriesId`
- `GET /api/progress` | `GET /api/progress/:sourceId/:seriesId` | `PUT /api/progress/:sourceId/:seriesId`
- `GET /api/read-chapters/:sourceId/:seriesId` | `PUT /api/read-chapters/:sourceId/:seriesId/:chapterId` | `DELETE /api/read-chapters/:sourceId/:seriesId/:chapterId`
- `GET /api/preferences` | `PUT /api/preferences`

### What's Left to the Builder
- Exact CSS spacing/typography scale tweaks and micro-transitions (while meeting WCAG AA contrast and `prefers-reduced-motion`).
- Internal helper decomposition inside adapters, repositories, and React hooks.
- Specific unit test file granularity under `tests/`.
