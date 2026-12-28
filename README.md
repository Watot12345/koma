# Koma — Personal Manga & Manhwa Reader

Koma is a lightweight, mobile-first, self-hosted web reader for manga and manhwa. It streams chapters directly from upstream sources without storing giant image archives on disk, keeping only your reading library, progress, and preferences in a local SQLite database.

- **Landing / Install Page (GitHub Pages):** https://watot12345.github.io/koma/ *(enable once in GitHub **Settings → Pages → Build and deployment → Source: GitHub Actions**)*

## Features

- **Adaptive Reading Modes:** Gapless vertical **Long Strip** for manhwa/manhua and **Single / Double-Page** (RTL & LTR) for manga.
- **Power-Reader UX:** Hands-free **Auto-Scroll** (smart pause on touch/wheel/`Escape` + speed slider), **Night Dimmer** (0–60%), **Warm Night Tint** (0–40%), **Keep Screen Awake** (Wake Lock API), **Per-Series Reader Overrides**, **Next-Chapter Preloading**, **Incognito Mode**, **Fullscreen** toggle, **OLED Black / Sepia** reader canvases, next-page preloading, paged & long-strip scrubbers, tap zones, keyboard shortcuts (`ArrowLeft`/`ArrowRight`, `Space`/`Shift+Space`, `j`/`k`, `a`, `[`/`]`, `Escape`), and auto-hiding chrome on scroll.
- **Mobile-First PWA:** Safe-area insets, 44px touch targets, bottom tab navigation, bottom-sheet modals, and installable Web App Manifest.
- **Browse & Library:** **Grid / Compact / List** view switcher, **Check Updates** for new unread chapters, live library search, sorting, status tabs, horizontal Continue Reading carousel, and **JSON Backup Export/Import**.
- **Pluggable Sources:** Built-in **MangaDex** adapter plus optional **Suwayomi-Server** (Tachidesk) GraphQL adapter for multi-source reading.
- **Hardened Image Proxy:** Streaming proxy with SSRF allowlist validation, raster MIME filtering, and sandbox CSP headers.

## Quick Start (Local Development)

Requirements: **Node.js 22+**.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173` (Vite dev server) or build and run the production bundle:

```bash
npm run build
npm start
```

Open `http://localhost:3001`.

## Phone Wi-Fi / LAN & PWA Install

Koma binds to `0.0.0.0` by default (`HOST=0.0.0.0`) so you can read from your phone on the same Wi-Fi network:

```bash
# Development mode on LAN
npm run dev:lan

# Or production mode on LAN
npm run build && npm start
```

1. Find your computer's local IP address (e.g. `ip addr` or `ifconfig`, such as `192.168.1.42`).
2. Open `http://192.168.1.42:3001` on your phone browser.
3. Tap **Add to Home Screen** (iOS Safari or Android Chrome) to install Koma as a standalone full-screen app.

## Connecting Suwayomi-Server (Optional)

Copy `.env.example` to `.env` (or pass environment variables directly) and set `SUWAYOMI_URL`:

```bash
SUWAYOMI_URL=http://localhost:4567 npm start
```

If your Suwayomi instance requires authentication, also set `SUWAYOMI_AUTH`.

## Self-Hosting with Docker

```bash
docker compose up -d --build
```

Your SQLite database is persisted in `./data/manwha.db` on the host. To run Suwayomi-Server alongside Koma, uncomment the `suwayomi` service in `docker-compose.yml` and set `SUWAYOMI_URL=http://suwayomi:4567`.

## Scripts & Testing

```bash
npm test        # Run all Vitest unit, component, style, and flow tests
npm run typecheck  # Run strict TypeScript checking
npm run build   # Build production client bundle to dist/client/
```

## Notes

- Koma ships with **zero demo/seed data** — your SQLite library starts empty until you add series or import a backup JSON.
- Backup files are exported from the Library page as `koma-backup.json` and can be re-imported at any time.
