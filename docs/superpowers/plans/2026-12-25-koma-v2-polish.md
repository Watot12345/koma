# Koma v2 Polish Implementation Plan

**Goal:** Resolve the minor review findings from Koma v1 across the Reader, Browse, App Settings, and CSS layers.

**Branch:** `main` (incremental TDD commits pushed to `origin/main`)

## Tasks

### Task 1: ReaderPage Keyboard Shortcuts, Edge Tap Zones, 429 Retry, & >500 Chapter Fetch
- **Files:** `src/client/pages/ReaderPage.tsx`, `tests/client/pages/ReaderPage.test.tsx`
- Add `Space` / `Shift+Space` / `j` / `k` keyboard shortcuts in paged mode (ignoring inputs and open modals).
- Add left/right 25% edge tap zones on `.reader-paged__spread` (RTL-aware; center 50% toggles toolbar).
- Format `ApiError(429)` rate-limit errors with friendly copy and render a `Retry` button on `metaError` / `pagesError`.
- Loop `getChapters` with `offset` up to `total` so series with >500 chapters load completely in the reader chapter picker and prev/next navigation.
- Render `.reader-toolbar__title` as `<h1>` so `ReaderPage` has a top-level heading landmark.

### Task 2: BrowsePage Load-More Retry & App.tsx Optimistic Prefs Rollback
- **Files:** `src/client/pages/BrowsePage.tsx`, `src/client/App.tsx`, `tests/client/pages/BrowsePage.test.tsx`, `tests/client/App.test.tsx`
- Track whether the failed request in `BrowsePage` was `'initial'` or `'load-more'` so clicking `Retry` after a failed `Load More` retries from the current `offset` instead of resetting to `0`.
- Add `<h1 className="sr-only">Browse Series</h1>` heading landmark on `BrowsePage`.
- In `App.tsx`, capture previous `prefs` before optimistic updates in `handleLanguageChange` and `handleRatingToggle`, and restore previous `prefs` if `updatePreferences` rejects.

### Task 3: Accessibility, Contrast, & Reduced-Motion CSS Polish
- **Files:** `src/client/pages/LibraryPage.tsx`, `src/client/styles/base.css`, `src/client/styles/reader.css`, `tests/client/pages/LibraryPage.test.tsx`
- Add `<h1 className="sr-only">Library</h1>` on `LibraryPage` when non-empty and render both `Continue Reading` and `Library` as `<h2>` so heading order never skips (`h1 -> h2 -> h3`).
- In `base.css`, adjust `.btn-primary:hover:not(:disabled)` to darken `--accent-brand-strong` (`color-mix(in oklab, var(--accent-brand-strong) 86%, black)`) to keep white text contrast >= 4.5:1.
- In `base.css`, replace `.chapter-row--read { opacity: 0.65; }` with muting `.chapter-row--read .chapter-row__link` so the read/unread toggle button preserves full contrast.
- In `reader.css`, wrap `.reader-progress-bar--paged` and `.reader-toolbar` transitions inside `@media (prefers-reduced-motion: no-preference)`.
