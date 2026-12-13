# Koma — Personal Manga & Manhwa Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **Koma**, a branded, personal-only manga and manhwa web reader that streams metadata and chapter pages on demand from external sources (starting with MangaDex) while persisting only lightweight library, per-chapter read history, and progress data in local SQLite.

**Architecture:** A single TypeScript repository split into a **Hono** Node.js backend (`src/server`) hosting a pluggable `SourceAdapter` registry, an allowlist-validated streaming image proxy, and a `better-sqlite3` repository, paired with a **Vite + React** SPA (`src/client`) featuring Koma's custom SVG brand identity, modern vanilla CSS tokens (`light-dark()`), and native web platform APIs (`content-visibility: auto`, `scrollend`, `fetchpriority`, `<dialog closedby="any">`, `animation-timeline: scroll()`).

**Tech Stack:** Node.js 22+, TypeScript (strict), Hono + `@hono/node-server`, `better-sqlite3`, Vite, React 19, React Router v7, Vitest, React Testing Library, JSDOM.

**Spec (Context, PRD, Brand/Logo, Architecture, UI/UX, UX Gaps, Foundation Skills):** [docs/superpowers/specs/2026-12-13-manga-manhwa-reader-design.md](../../specs/2026-12-13-manga-manhwa-reader-design.md)

## Global Constraints

- **Runtime:** Node.js `>= 22`, TypeScript strict mode (`"strict": true`).
- **Production Data Integrity:** Zero static/mock/hardcoded series, chapters, or demo seed rows in `src/`. SQLite initializes with an empty schema (`CREATE TABLE IF NOT EXISTS ...`). All mock responses and test fixtures live strictly under `tests/`.
- **Strict TDD (`test-driven-development`):** Every task writes failing tests first, verifies RED, implements minimal code, verifies GREEN (and full suite), and commits.
- **Verification & Review (`verification-before-completion`, `requesting-code-review`):** Run fresh `npx vitest run` and `npm run typecheck` before claiming any task done.
- **Proxy Security (SSRF):** `GET /api/proxy/image` validates `https:` protocol only and matches the exact or subdomain hostname against the active `SourceAdapter`'s `allowedImageHosts`, rejecting anything else with `403` and never writing images to disk.
- **Modern Web Guidance:**
  - `content-visibility: auto` + `contain-intrinsic-size: auto none auto 1200px` ONLY on below-the-fold chapter panels (`index >= 2`), never above-the-fold (`index < 2`).
  - Persist reading progress on `scrollend` (150ms debounced `scroll` fallback only when `!('onscrollend' in window)`), never on raw `scroll` frames.
  - `fetchpriority="high"` ONLY on top 1–2 LCP images (never paired with `loading="lazy"`); `loading="lazy"` alone on below-the-fold images (never paired with `fetchpriority="low"`).
  - `<dialog closedby="any">` opened via `showModal()` with explicit close button, `aria-labelledby`, and bounding-box backdrop click fallback when `!('closedBy' in HTMLDialogElement.prototype)`.
  - `<meta name="color-scheme" content="light dark">` + minimal synchronous inline FOUC script in `index.html` + CSS `:root:has(> head > meta[name="color-scheme"][content="dark"|"light"])` mapping + tri-state theme control (`System`, `Light`, `Dark`) inside Settings.
  - Scroll progress bar uses `animation-timeline: scroll()` scaling `transform: scaleX(0 -> 1)` inside `@media (prefers-reduced-motion: no-preference)` and `@supports (animation-timeline: scroll())`, with a minimal JS scroll fallback only when unsupported.

## Review Focus

- **SSRF / open-proxy bypass on `/api/proxy/image`:** Non-HTTPS URLs, localhost/private IPs, userinfo URLs (`https://user@uploads.mangadex.org/...`), and lookalike suffixes (`https://uploads.mangadex.org.evil.com/...`) must return `403` without invoking upstream `fetch`. *(Pinned in Task 4)*
- **Oneshots (`chapter: null`), empty chapters, & `429` rate limits from MangaDex:** Chapters with `chapter: null` or `pages: 0` must normalize cleanly; upstream `429` responses must surface a structured `RateLimitError` (`429`) so UI shows a friendly retry banner. *(Pinned in Task 3 & Task 8)*
- **Empty database cold start:** Fresh SQLite DB has zero rows; `/api/library`, `/api/progress`, and `/` must return empty states with a CTA to `/browse` and zero hardcoded/fallback demo items. *(Pinned in Task 2 & Task 8)*
- **Browser fallbacks (`scrollend`, `closedby`, `animation-timeline`):** When `'onscrollend' in window` is false, progress persists after scroll settles; when `'closedBy' in HTMLDialogElement.prototype` is false, clicking outside `<dialog>` closes it while clicking inside does not. *(Pinned in Task 7)*
- **Rapid chapter switching & broken individual panels:** Navigating to a new chapter mid-flight must abort/ignore stale `/pages` responses; a single failed panel image must show an inline Retry button without reloading the whole chapter. *(Pinned in Task 10)*

---

## File Structure

| Path | Responsibility |
|---|---|
| `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `index.html` | Project configuration, dev/build/test scripts, FOUC-free color-scheme bootstrap, Koma favicon & title |
| `public/favicon.svg` | Custom geometric split-panel SVG favicon for Koma |
| `src/shared/types.ts` | Normalized domain models shared between server and client |
| `src/shared/readerMode.ts` | Resolves `'auto'` reading mode & direction from `ReaderPreferences` + `ContentType` |
| `src/server/db/database.ts` | Initializes `better-sqlite3` with WAL mode and empty schema |
| `src/server/db/repository.ts` | SQLite CRUD for `library_entries`, `reading_progress`, `read_chapters`, `reader_preferences` |
| `src/server/sources/types.ts` | `SourceAdapter` interface, `SourceRateLimitError`, and `SourceRegistry` |
| `src/server/sources/mangadex.ts` | Official MangaDex v5 REST API adapter (injectable `fetchFn`) |
| `src/server/proxy/imageProxy.ts` | Allowlist URL validator + streaming image proxy handler |
| `src/server/app.ts`, `src/server/index.ts` | Hono API routes, production static serving, server entrypoint |
| `src/client/components/BrandLogo.tsx` | Reusable Koma SVG logo (`icon` and `wordmark` variants, Light/Dark adaptive) |
| `src/client/styles/tokens.css`, `base.css`, `reader.css` | Koma brand design tokens (`light-dark()`), layout, skeletons, `content-visibility`, scroll progress bar |
| `src/client/hooks/useTheme.ts`, `useScrollEnd.ts` | Color-scheme persistence/sync hook and `scrollend` + fallback hook |
| `src/client/components/ModalDialog.tsx`, `SeriesCard.tsx` | Native `<dialog closedby="any">` wrapper and priority-aware cover card |
| `src/client/api/client.ts` | Typed client for all `/api/*` endpoints with `AbortSignal` and `429` error handling |
| `src/client/main.tsx`, `App.tsx` | React Router setup and compact Koma navigation shell |
| `src/client/pages/LibraryPage.tsx`, `BrowsePage.tsx` | Personal Library + Continue Reading (`/`) and External Source Discovery (`/browse`) |
| `src/client/pages/SeriesDetailPage.tsx` | Series metadata, Library status control, chapter list with per-chapter read toggles |
| `src/client/pages/ReaderPage.tsx` | Long-Strip manhwa + Single/Double-Page manga reader, per-panel retry, settings & chapter modals |

---

### Task 1: Project Foundation, Shared Domain Types, & Reader-Mode Resolver

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `index.html`
- Create: `src/shared/types.ts`
- Create: `src/shared/readerMode.ts`
- Test: `tests/shared/readerMode.test.ts`

**Interfaces:**
- Produces:
  - `src/shared/types.ts`: `ContentType`, `LibraryStatus`, `ReadingMode`, `ReadingDirection`, `FitMode`, `ContentRating`, `SeriesSummary`, `SeriesDetail`, `ChapterSummary`, `ChapterPage`, `ChapterPages`, `LibraryEntry`, `ReadingProgress`, `ReadChapter`, `ReaderPreferences`, `SearchParams`, `SearchResult`, `SourceInfo`, `DEFAULT_READER_PREFERENCES`
  - `src/shared/readerMode.ts`: `resolveReaderSettings(prefs: Pick<ReaderPreferences, 'readingMode' | 'direction'>, contentType: ContentType): { readingMode: Exclude<ReadingMode, 'auto'>; direction: Exclude<ReadingDirection, 'auto'> }`

- [ ] **Step 1: Initialize git repo and project scaffold**

Initialize git (`git init`), create `.gitignore` (ignoring `node_modules/`, `dist/`, `data/*.db*`), `package.json` with scripts (`dev`, `build`, `start`, `test`, `typecheck`), `tsconfig.json` (`strict: true`, `moduleResolution: "bundler"`), `vite.config.ts` (proxying `/api` to `http://localhost:3001`), `vitest.config.ts` (Node default + `environmentMatchGlobs` for `tests/client/**` using `jsdom`), and `index.html` containing `<title>Koma — Manga & Manhwa Reader</title>`, `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`, and `<meta name="color-scheme" content="light dark">` followed immediately by the synchronous inline FOUC-prevention script (`try { document.querySelector('meta[name="color-scheme"]').content = localStorage.getItem('color-scheme') ?? 'light dark'; } catch {}`). Run `npm install`.

- [ ] **Step 2: Create `src/shared/types.ts`**

Define all normalized domain interfaces matching Section 9 of the spec plus `DEFAULT_READER_PREFERENCES` (`readingMode: 'auto'`, `direction: 'auto'`, `fitMode: 'width'`, `maxWidthPx: 900`, `preferredLanguage: 'en'`, `contentRatings: ['safe', 'suggestive']`).

- [ ] **Step 3: Write the failing test in `tests/shared/readerMode.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { resolveReaderSettings } from '../../src/shared/readerMode';

describe('resolveReaderSettings', () => {
  it('auto-selects long-strip ltr for manhwa and manhua', () => {
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'manhwa'))
      .toEqual({ readingMode: 'long-strip', direction: 'ltr' });
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'manhua'))
      .toEqual({ readingMode: 'long-strip', direction: 'ltr' });
  });

  it('auto-selects single-page rtl for manga and unknown', () => {
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'manga'))
      .toEqual({ readingMode: 'single-page', direction: 'rtl' });
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'unknown'))
      .toEqual({ readingMode: 'single-page', direction: 'rtl' });
  });

  it('honors explicit user overrides over auto-detection', () => {
    expect(resolveReaderSettings({ readingMode: 'double-page', direction: 'ltr' }, 'manga'))
      .toEqual({ readingMode: 'double-page', direction: 'ltr' });
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/shared/readerMode.test.ts`
Expected: FAIL with module not found for `../../src/shared/readerMode`.

- [ ] **Step 5: Implement `resolveReaderSettings` in `src/shared/readerMode.ts`**

Resolve `'auto'` values based on whether `contentType` is `'manhwa' | 'manhua'` vs `'manga' | 'unknown'`, preserving any non-`'auto'` preference verbatim.

- [ ] **Step 6: Run tests and typecheck**

Run: `npx vitest run && npm run typecheck`
Expected: PASS (3 tests), zero TypeScript errors.

- [ ] **Step 7: Commit**

```bash
git add .gitignore package.json package-lock.json tsconfig.json vite.config.ts vitest.config.ts index.html src/shared tests/shared
git commit -m "chore: scaffold Koma foundation, domain types, and reader-mode resolver"
```

---

### Task 2: SQLite Schema & Personal Data Repository

**Files:**
- Create: `src/server/db/database.ts`
- Create: `src/server/db/repository.ts`
- Test: `tests/server/db/repository.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts` (`LibraryEntry`, `LibraryStatus`, `ReadingProgress`, `ReadChapter`, `ReaderPreferences`, `DEFAULT_READER_PREFERENCES`)
- Produces:
  - `createDatabase(dbPath: string): Database.Database`
  - `class LibraryRepository`:
    - `listLibrary(status?: LibraryStatus): LibraryEntry[]`
    - `upsertLibraryEntry(input: Omit<LibraryEntry, 'addedAt' | 'updatedAt'>): LibraryEntry`
    - `updateLibraryStatus(sourceId: string, seriesId: string, status: LibraryStatus): LibraryEntry | null`
    - `removeLibraryEntry(sourceId: string, seriesId: string): boolean`
    - `listProgress(limit?: number): ReadingProgress[]`
    - `getProgress(sourceId: string, seriesId: string): ReadingProgress | null`
    - `upsertProgress(input: Omit<ReadingProgress, 'updatedAt'>): ReadingProgress`
    - `listReadChapters(sourceId: string, seriesId: string): ReadChapter[]`
    - `markChapterRead(sourceId: string, seriesId: string, chapterId: string): ReadChapter`
    - `unmarkChapterRead(sourceId: string, seriesId: string, chapterId: string): boolean`
    - `getPreferences(): ReaderPreferences`
    - `savePreferences(prefs: ReaderPreferences): ReaderPreferences`

- [ ] **Step 1: Write the failing tests in `tests/server/db/repository.test.ts`**

Use `createDatabase(':memory:')` in `beforeEach` and assert:
1. `starts with empty library, progress, and read chapters (no seed data)` *(Review Focus pin)* — `listLibrary()` is `[]`, `listProgress()` is `[]`, `getPreferences()` returns `DEFAULT_READER_PREFERENCES`.
2. `upserts, filters by status, updates status, and removes library entries` — verifies composite key `(sourceId, seriesId)` uniqueness and status filtering.
3. `stores and orders reading progress by updatedAt DESC including non-library series metadata` — verifies `seriesTitle`, `coverUrl`, `contentType`, `pageIndex`, `scrollRatio` round-trip.
4. `tracks individual read chapters independently and supports unmark` — marks 2 chapters read (including out-of-order IDs), verifies `listReadChapters`, unmarks one, verifies remaining.
5. `persists and retrieves reader preferences` — saves custom `ReaderPreferences` (including `contentRatings` JSON array) and reads them back.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/server/db/repository.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `createDatabase` in `src/server/db/database.ts` and `LibraryRepository` in `src/server/db/repository.ts`**

Enable `PRAGMA journal_mode = WAL;` (for file paths) and create tables `library_entries`, `reading_progress`, `read_chapters`, and `reader_preferences` (`id INTEGER PRIMARY KEY CHECK (id = 1)`). Zero seed rows. Use parameterized prepared statements in `LibraryRepository`.

- [ ] **Step 4: Run full test suite**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/db tests/server/db
git commit -m "feat: add SQLite schema and personal library/progress repository"
```

---

### Task 3: Pluggable `SourceAdapter` Registry & `MangaDexAdapter`

**Files:**
- Create: `src/server/sources/types.ts`
- Create: `src/server/sources/mangadex.ts`
- Test: `tests/server/sources/mangadex.test.ts`
- Test Fixture: `tests/fixtures/mangadexFixtures.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts` (`SearchParams`, `SearchResult`, `SeriesDetail`, `ChapterSummary`, `ChapterPages`, `SourceInfo`)
- Produces:
  - `class SourceRateLimitError extends Error { readonly retryAfterSec?: number }`
  - `interface SourceAdapter`:
    - `readonly id: string`
    - `readonly name: string`
    - `readonly allowedImageHosts: readonly string[]`
    - `search(params: SearchParams): Promise<SearchResult>`
    - `getSeries(seriesId: string): Promise<SeriesDetail | null>`
    - `getChapters(seriesId: string, opts?: { language?: string; order?: 'asc' | 'desc'; offset?: number; limit?: number }): Promise<{ chapters: ChapterSummary[]; total: number }>`
    - `getChapterPages(chapterId: string): Promise<ChapterPages>`
  - `class SourceRegistry`: `register(adapter)`, `get(id)`, `list(): SourceInfo[]`
  - `class MangaDexAdapter implements SourceAdapter`: `constructor(fetchFn?: typeof fetch)`

- [ ] **Step 1: Write test fixtures (`tests/fixtures/mangadexFixtures.ts`) and failing tests (`tests/server/sources/mangadex.test.ts`)**

Test against injected fake `fetchFn` (zero live network calls):
1. `normalizes search results with cover URLs and infers contentType from originalLanguage (ko->manhwa, zh->manhua, ja->manga)` — verifies query params (`title`, `contentRating[]`, `originalLanguage[]`, `includes[]=cover_art`) and normalized `SeriesSummary[]`.
2. `returns null from getSeries when MangaDex responds 404` and normalizes authors/artists/description/tags on `200`.
3. `normalizes chapters including oneshots with null chapterNumber and external/0-page chapters without throwing` *(Review Focus pin)* — asserts `chapterNumber: null` is preserved cleanly and `scanlationGroup` is extracted.
4. `throws SourceRateLimitError with retryAfterSec when upstream responds 429` *(Review Focus pin)*.
5. `builds proxied page URLs from at-home/server response` — asserts returned `pages[i].imageUrl` uses `/api/proxy/image?source=mangadex&url=...` pointing to `${baseUrl}/data/${hash}/${filename}`.
6. `exposes allowedImageHosts containing uploads.mangadex.org and *.mangadex.network` and registers cleanly in `SourceRegistry`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/server/sources/mangadex.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `SourceAdapter`, `SourceRateLimitError`, `SourceRegistry` (`src/server/sources/types.ts`) and `MangaDexAdapter` (`src/server/sources/mangadex.ts`)**

Rewrite cover URLs and chapter page URLs to `/api/proxy/image?source=mangadex&url=<encodeURIComponent(rawUrl)>`. Include a polite `User-Agent: KomaReader/1.0` header on upstream MangaDex requests. Throw `SourceRateLimitError` on `429` (parsing `Retry-After` if present).

- [ ] **Step 4: Run full test suite**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/sources tests/server/sources tests/fixtures
git commit -m "feat: add pluggable SourceRegistry and MangaDexAdapter"
```

---

### Task 4: Allowlist-Validated Streaming Image Proxy

**Files:**
- Create: `src/server/proxy/imageProxy.ts`
- Test: `tests/server/proxy/imageProxy.test.ts`

**Interfaces:**
- Consumes: `SourceRegistry` (`src/server/sources/types.ts`)
- Produces:
  - `isAllowedImageUrl(rawUrl: string, allowedHosts: readonly string[]): boolean`
  - `createImageProxyHandler(registry: SourceRegistry, fetchFn?: typeof fetch): (c: Context) => Promise<Response>`

- [ ] **Step 1: Write the failing tests in `tests/server/proxy/imageProxy.test.ts`**

1. `allows exact and wildcard subdomain HTTPS hosts from the adapter allowlist` (`https://uploads.mangadex.org/covers/1/a.jpg`, `https://cmdxd98sb0x3yprd.mangadex.network/data/hash/1.png`).
2. `rejects SSRF and bypass inputs with 403 without calling upstream fetch` *(Review Focus pin)*: `http://uploads.mangadex.org/a.jpg`, `http://127.0.0.1:3001/api/library`, `https://uploads.mangadex.org.evil.com/a.jpg`, `https://user:pass@uploads.mangadex.org/a.jpg`, unknown `source`, malformed URL.
3. `streams upstream image bytes with Content-Type and Cache-Control: public, max-age=3600` and rejects non-image upstream `Content-Type` (`text/html`) with `502`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/server/proxy/imageProxy.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/server/proxy/imageProxy.ts`**

Parse via `new URL(rawUrl)`; require `protocol === 'https:'`, empty `username`/`password`, no explicit non-443 port, and exact or `*.<suffix>` hostname match (lowercase). Stream `upstream.body` directly into `Response` with `Cache-Control: public, max-age=3600`.

- [ ] **Step 4: Run full test suite**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/proxy tests/server/proxy
git commit -m "feat: add allowlist-validated streaming image proxy"
```

---

### Task 5: Hono REST API Server & Route Integration

**Files:**
- Create: `src/server/app.ts`
- Create: `src/server/index.ts`
- Test: `tests/server/app.test.ts`

**Interfaces:**
- Consumes: `createDatabase`, `LibraryRepository`, `SourceRegistry`, `SourceRateLimitError`, `MangaDexAdapter`, `createImageProxyHandler`
- Produces:
  - `createApp(deps: { repository: LibraryRepository; registry: SourceRegistry; fetchFn?: typeof fetch }): Hono`

- [ ] **Step 1: Write the failing API integration tests in `tests/server/app.test.ts`**

Exercise via `app.request(...)` with in-memory SQLite and a fake `SourceAdapter`:
1. `GET /api/sources` returns registered sources list.
2. `GET /api/sources/mangadex/search?q=solo` forwards params and returns `SearchResult`; unknown source returns `404`; `SourceRateLimitError` returns `429` JSON `{ error, retryAfterSec }`.
3. `GET /api/sources/mangadex/series/:id`, `/chapters`, and `/chapters/:chapterId/pages` return expected JSON and `404` when missing.
4. `Library CRUD`: `GET /api/library` starts `[]`, `POST /api/library` creates (`201`), `PATCH /api/library/:sourceId/:seriesId` updates status (`200`), `DELETE /api/library/:sourceId/:seriesId` removes (`200`). Invalid status returns `400`.
5. `Progress & Read Chapters`: `PUT /api/progress/:sourceId/:seriesId` saves and `GET /api/progress` lists it; `PUT` and `DELETE /api/read-chapters/:sourceId/:seriesId/:chapterId` toggle read state and `GET /api/read-chapters/:sourceId/:seriesId` returns the list.
6. `Preferences`: `GET /api/preferences` returns defaults; `PUT /api/preferences` persists and returns updated preferences; invalid enum values return `400`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/server/app.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/server/app.ts` and `src/server/index.ts`**

Wire all `/api/*` routes with explicit validation (`400`), `404`, and `SourceRateLimitError -> 429` error handling. In `src/server/index.ts`, ensure `data/` exists, open `data/manwha.db`, register `MangaDexAdapter`, mount static SPA in production, and listen on `Number(process.env.PORT ?? 3001)`.

- [ ] **Step 4: Run full test suite & typecheck**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/app.ts src/server/index.ts tests/server/app.test.ts
git commit -m "feat: wire Hono API routes and server entrypoint"
```

---

### Task 6: Brand Identity, Custom SVG Logo/Favicon (`Koma`), & Design Tokens

**Files:**
- Create: `public/favicon.svg`
- Create: `src/client/components/BrandLogo.tsx`
- Create: `src/client/styles/tokens.css`
- Create: `src/client/styles/base.css`
- Test: `tests/client/components/BrandLogo.test.tsx`

**Interfaces:**
- Produces:
  - `public/favicon.svg` (standalone geometric 3-panel Koma SVG icon with crimson-vermilion accent `#ef4444`)
  - `BrandLogo({ variant?: 'icon' | 'wordmark'; size?: number })`
  - CSS design tokens in `tokens.css` (`--bg-canvas`, `--bg-surface`, `--text-primary`, `--text-muted`, `--accent-brand`, `--badge-manhwa`, `--badge-manga`) using `light-dark(...)` and `:root:has(> head > meta[name="color-scheme"][content="dark"|"light"])`

- [ ] **Step 1: Write the failing test in `tests/client/components/BrandLogo.test.tsx`**

1. `renders accessible SVG mark and "Koma" wordmark in wordmark variant` — asserts `<svg aria-hidden="true">` and visible `"Koma"` text.
2. `renders icon-only variant with accessible label "Koma" and no wordmark text` — asserts `role="img"` / `aria-label="Koma"` on `<svg>`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/client/components/BrandLogo.test.tsx`
Expected: FAIL with module not found.

- [ ] **Step 3: Create `public/favicon.svg`, `src/client/components/BrandLogo.tsx`, `src/client/styles/tokens.css`, and `src/client/styles/base.css`**

- Design the crisp geometric 3-panel split-frame SVG mark (`viewBox="0 0 32 32"`) in both `public/favicon.svg` and `BrandLogo.tsx` (using `currentColor` + `var(--accent-brand, #ef4444)`).
- In `tokens.css`: define `:root { color-scheme: light dark; &:has(> head > meta[name="color-scheme"][content="dark"]) { color-scheme: dark; } &:has(> head > meta[name="color-scheme"][content="light"]) { color-scheme: light; } }` and Koma's dark-first / warm-paper-light `light-dark()` tokens, tabular-nums utility, and skeleton placeholder styles.

- [ ] **Step 4: Run full test suite & typecheck**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/favicon.svg src/client/components/BrandLogo.tsx src/client/styles/tokens.css src/client/styles/base.css tests/client/components/BrandLogo.test.tsx
git commit -m "feat: add Koma brand logo, favicon, and light-dark CSS design tokens"
```

---

### Task 7: Modern Web UI Primitives & Theme/Scroll Hooks

**Files:**
- Create: `src/client/hooks/useTheme.ts`
- Create: `src/client/hooks/useScrollEnd.ts`
- Create: `src/client/components/ModalDialog.tsx`
- Create: `src/client/components/SeriesCard.tsx`
- Test: `tests/client/hooks/useTheme.test.tsx`
- Test: `tests/client/hooks/useScrollEnd.test.tsx`
- Test: `tests/client/components/ModalDialog.test.tsx`
- Test: `tests/client/components/SeriesCard.test.tsx`

**Interfaces:**
- Consumes: `src/shared/types.ts` (`SeriesSummary`, `LibraryStatus`)
- Produces:
  - `useTheme(): { theme: 'system' | 'light' | 'dark'; setTheme: (next: 'system' | 'light' | 'dark') => void }`
  - `useScrollEnd(target: Window | HTMLElement | null, onScrollEnd: () => void, fallbackDelayMs?: number): void`
  - `ModalDialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode })`
  - `SeriesCard({ series, isPriority?, statusBadge?, subtitle?, to }: SeriesCardProps)`

- [ ] **Step 1: Write the failing tests for hooks and primitives**

1. `tests/client/hooks/useTheme.test.tsx`: defaults to `'system'` (`light dark`), persists `'dark'`/`'light'` to `localStorage` + `<meta name="color-scheme">`, removes `localStorage` key on `'system'`, syncs on `window` `storage` event.
2. `tests/client/hooks/useScrollEnd.test.tsx` *(Review Focus pin)*: fires on native `scrollend` when `'onscrollend' in window` is true; falls back to 150ms debounced `scroll` when unsupported.
3. `tests/client/components/ModalDialog.test.tsx` *(Review Focus pin)*: renders `<dialog closedby="any">` with `aria-labelledby`, opens via `showModal()`, has explicit Close button, and closes on backdrop click outside `getBoundingClientRect()` (ignoring inside clicks) when `!('closedBy' in HTMLDialogElement.prototype)`.
4. `tests/client/components/SeriesCard.test.tsx`: `isPriority={true}` sets `fetchpriority="high"` WITHOUT `loading="lazy"`; default sets `loading="lazy"` WITHOUT `fetchpriority`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/client/hooks tests/client/components/ModalDialog.test.tsx tests/client/components/SeriesCard.test.tsx`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `useTheme.ts`, `useScrollEnd.ts`, `ModalDialog.tsx`, and `SeriesCard.tsx`**

Follow `modern-web-guidance` requirements verbatim (spread `closedby="any"` cleanly for TypeScript, guard `localStorage` in `try/catch`, never clear stored theme on `matchMedia` change).

- [ ] **Step 4: Run full test suite & typecheck**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/hooks src/client/components/ModalDialog.tsx src/client/components/SeriesCard.tsx tests/client/hooks tests/client/components/ModalDialog.test.tsx tests/client/components/SeriesCard.test.tsx
git commit -m "feat: add theme hook, scrollend hook, ModalDialog, and SeriesCard primitives"
```

---

### Task 8: App Shell, API Client, Library Page (`/`), & Browse Page (`/browse`)

**Files:**
- Create: `src/client/api/client.ts`
- Create: `src/client/pages/LibraryPage.tsx`
- Create: `src/client/pages/BrowsePage.tsx`
- Create: `src/client/App.tsx`
- Create: `src/client/main.tsx`
- Test: `tests/client/pages/LibraryPage.test.tsx`
- Test: `tests/client/pages/BrowsePage.test.tsx`

**Interfaces:**
- Consumes: `src/shared/types.ts`, `BrandLogo`, `SeriesCard`, `ModalDialog`, `useTheme`
- Produces:
  - `ApiError` (with `status`, `retryAfterSec?`), `ApiClient` interface & `apiClient` instance
  - `LibraryPage`, `BrowsePage`, `App`

- [ ] **Step 1: Write the failing page tests**

1. `tests/client/pages/LibraryPage.test.tsx` *(Review Focus pin)*:
   - Renders clean empty state with Koma logo and CTA link to `/browse` when library and progress are empty (zero hardcoded/demo cards).
   - Renders **Continue Reading** strip (including a series not in Library) and filters the **Library** grid by status tabs (`All`, `Reading`, `Plan to Read`, `Completed`, `On Hold`, `Dropped`).
2. `tests/client/pages/BrowsePage.test.tsx` *(Review Focus pin)*:
   - Loads initial series from active source and renders `SeriesCard`s (top 2 with `fetchpriority="high"`, rest with `loading="lazy"`).
   - Search input and content-type filter (`All`, `Manhwa`, `Manga`) call `searchSeries` with updated params.
   - Renders a friendly rate-limit message + Retry button when `searchSeries` rejects with `ApiError(429)`.

- [ ] **Step 2: Run page tests to verify they fail**

Run: `npx vitest run tests/client/pages/LibraryPage.test.tsx tests/client/pages/BrowsePage.test.tsx`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `src/client/api/client.ts`, `LibraryPage.tsx`, `BrowsePage.tsx`, `App.tsx`, and `main.tsx`**

- Compact top nav: `<BrandLogo variant="wordmark" />`, `Library`, `Browse`, and a Settings icon button opening a `<ModalDialog>` with the tri-state `System` / `Light` / `Dark` theme selector and default language/content-rating preferences (no persistent theme toggle cluttering the header).
- Include structural loading skeletons on both pages.

- [ ] **Step 4: Run full test suite & typecheck**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/api src/client/pages/LibraryPage.tsx src/client/pages/BrowsePage.tsx src/client/App.tsx src/client/main.tsx tests/client/pages
git commit -m "feat: add API client, Koma app shell, Library page, and Browse page"
```

---

### Task 9: Series Detail Page & Per-Chapter Read Tracking UI

**Files:**
- Create: `src/client/pages/SeriesDetailPage.tsx`
- Modify: `src/client/App.tsx` (wire `/series/:sourceId/:seriesId` route)
- Test: `tests/client/pages/SeriesDetailPage.test.tsx`

**Interfaces:**
- Consumes: `ApiClient`, `src/shared/types.ts`
- Produces: `SeriesDetailPage`

- [ ] **Step 1: Write the failing tests in `tests/client/pages/SeriesDetailPage.test.tsx`**

1. Renders series cover with `fetchpriority="high"` (no `loading="lazy"`), title, synopsis, tags, and chapter list (showing `"Oneshot"` when `chapterNumber === null` and displaying `scanlationGroup`).
2. Shows `"Add to Library"` when not in library; clicking adds as `'reading'` and reveals status `<select>` + `"Remove"` button.
3. Shows `"Start Reading"` linking to first chapter when no progress exists, or `"Continue Ch. X"` linking to `progress.chapterId` when progress exists.
4. Marks read chapters from `listReadChapters` and toggles via `markChapterRead` / `unmarkChapterRead`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/client/pages/SeriesDetailPage.test.tsx`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/client/pages/SeriesDetailPage.tsx` and wire route in `src/client/App.tsx`**

Include ascending/descending chapter sort toggle, scanlation group label, current-progress badge, and empty-chapters guidance (e.g., hint to change preferred language in Settings).

- [ ] **Step 4: Run full test suite & typecheck**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/pages/SeriesDetailPage.tsx src/client/App.tsx tests/client/pages/SeriesDetailPage.test.tsx
git commit -m "feat: add Series Detail page with library controls and per-chapter read toggles"
```

---

### Task 10: Dual-Format Reader (Long-Strip Manhwa + Paged Manga), Per-Panel Retry, & Modals

**Files:**
- Create: `src/client/styles/reader.css`
- Create: `src/client/pages/ReaderPage.tsx`
- Modify: `src/client/App.tsx` (wire `/read/:sourceId/:seriesId/:chapterId` route)
- Test: `tests/client/pages/ReaderPage.test.tsx`

**Interfaces:**
- Consumes: `ApiClient`, `resolveReaderSettings`, `useScrollEnd`, `useTheme`, `ModalDialog`, `src/shared/types.ts`
- Produces: `ReaderPage`

- [ ] **Step 1: Write the failing tests in `tests/client/pages/ReaderPage.test.tsx`**

1. `renders gapless long-strip panels for manhwa with fetchpriority="high" on first 2 panels and deferred class + loading="lazy" on panels index >= 2` — asserts `.reader-panel--deferred` ONLY on `index >= 2`, `fetchpriority="high"` ONLY on `index < 2` (never with `loading="lazy"`), and `loading="lazy"` ONLY on `index >= 2` (never with `fetchpriority="low"`).
2. `shows inline Retry button when a single panel image errors and reloads only that panel on click` *(Review Focus pin)*.
3. `renders single-page RTL reader for manga and navigates via ArrowLeft (next in RTL) and ArrowRight (prev in RTL)` — verifies page counter updates and auto-calls `markChapterRead` on last page.
4. `persists progress on scrollend in long-strip mode and marks chapter read when scrollRatio >= 0.9`.
5. `opens Reader Settings and Chapter List via ModalDialog and updates global preferences` — switching `readingMode` to `'double-page'` calls `savePreferences` and renders 2 pages side-by-side.
6. `aborts/ignores stale chapter page response when switching chapters mid-flight` *(Review Focus pin)* — verifies pages from Chapter 1 never flash inside Chapter 2.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/client/pages/ReaderPage.test.tsx`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/client/styles/reader.css`, `src/client/pages/ReaderPage.tsx`, and wire route in `src/client/App.tsx`**

- In `reader.css`:
  - `.reader-panel--deferred { content-visibility: auto; contain-intrinsic-size: auto none auto 1200px; }`
  - `.reader-progress-bar` using `transform-origin: 0 50%; animation: grow-progress auto linear; animation-timeline: scroll();` strictly inside `@media (prefers-reduced-motion: no-preference)` and `@supports (animation-timeline: scroll())` (`animation-timeline` AFTER `animation`).
- In `ReaderPage.tsx`:
  - Per-panel error state + Retry button (appends `?retry=<n>` cache-buster to that single panel `<img>`).
  - `AbortController` per chapter load; JS scroll fallback for `.reader-progress-bar` ONLY when `!CSS.supports('animation-timeline', 'scroll()')`.
  - Collapsible floating top bar, Next/Previous chapter footer bar, Settings `<ModalDialog>`, and Chapter List `<ModalDialog>`.

- [ ] **Step 4: Run full test suite, typecheck, and production build**

Run: `npx vitest run && npm run typecheck && npm run build`
Expected: All unit + integration + client tests PASS, zero TypeScript errors, clean production build.

- [ ] **Step 5: Commit**

```bash
git add src/client/styles/reader.css src/client/pages/ReaderPage.tsx src/client/App.tsx tests/client/pages/ReaderPage.test.tsx
git commit -m "feat: add dual-format Koma reader with per-panel retry and modern web optimizations"
```
