# Architecture

MyCollegio is a monolithic Node.js (Express 5) application that serves static HTML/CSS/JS pages from `public/` and JSON REST endpoints under `/api/*`.

## Request Lifecycle

1. **Static & Protected Pages (`server.js`):**
   - Public pages (`/index.html`, `/home.html`, `/predictor.html`, `/counselling.html`, `/hackathons.html`, `/senior-connect.html`, `/senior-videos.html`, `/mycollegio-ai.html`) are served from `public/`.
   - Role-restricted dashboard HTML routes (`/student-dashboard`, `/mentor-dashboard`, `/admin-dashboard`, `/admin.html`) pass through `protectDashboardPage()` before serving the HTML file.
2. **Global API Middleware (`server.js`):**
   - `securityHeaders` (`src/middleware/security.js`) sets CSP, `X-Frame-Options`, `X-Content-Type-Options`, and `Referrer-Policy`.
   - `cors` enforces an explicit origin allowlist (`ALLOWED_ORIGINS` / `CORS_ALLOWED_ORIGINS` / `CORS_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`) with `Vary: Origin`.
   - `rateLimit` (`src/middleware/security.js`) enforces request limits per IP (Upstash Redis REST when configured, bounded in-memory `Map` fallback).
   - `optionalAuth` and `csrfProtect` (`src/middleware/auth.js`) resolve `mc_session` cookies / Bearer tokens against `user_sessions` and enforce `X-CSRF-Token` on cookie-authenticated mutations.
3. **Routes & Services (`src/routes/`, `src/services/`):**
   - **21** route modules in `src/routes/` delegate business logic and external API calls to **16** service modules in `src/services/` (including `zoom_service.js` and `data_service.js`).
4. **Database Layer (`src/db/`):**
   - `src/db/sqlite.js` provides a unified async query API (`run`, `get`, `all`, `exec`). When `DATABASE_URL` is set, queries route to PostgreSQL (`src/db/postgres.js`); otherwise SQLite 3 (`mycollegio.db`) is used locally.

## Scheduled Background Tasks (`server.js`)

When started directly (`node server.js`), the server initializes three `setInterval` schedulers governed by `SYNC_INTERVAL_HOURS` (default `12`):
- `dataIntegrationService.startScheduler()` — cutoff and integration sync
- `opportunityDiscoveryService.startScheduler()` — Brabble.ai, API.sh, and Unstop sync + deadline cleanup
- `announcementsService.startScheduler()` — official admission notice sync

For serverless or external scheduling, `.github/workflows/scheduled-sync.yml` and `vercel.json` target `/api/opportunities/refresh` and `/api/cron/sync-opportunities` using `CRON_SECRET`.
