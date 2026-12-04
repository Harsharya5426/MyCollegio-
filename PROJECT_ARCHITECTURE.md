# MyCollegio — Project Architecture

## 1. High-Level Request Flow
```text
Browser (public/*.html + public/js/platform.js)
   │  Relative /api/* calls with credentials: 'include' + X-CSRF-Token
   ▼
Express 5 Server (server.js)
   ├── securityHeaders & rateLimit (src/middleware/security.js)
   ├── Explicit CORS Allowlist (server.js)
   ├── optionalAuth & csrfProtect (src/middleware/auth.js)
   ├── Route Modules (src/routes/*.js — 22 routers)
   ├── Service Layer (src/services/*.js — 13 services)
   │     ├── Brevo Transactional Email API (otp_delivery_service.js)
   │     ├── Google Gemini API (ai_service.js)
   │     ├── Brabble.ai & API.sh (opportunity_discovery_service.js)
   │     ├── Zoom Server-to-Server OAuth (zoom_service.js)
   │     └── Payment HMAC & Webhook Verification (payment_service.js)
   └── Database Abstraction (src/db/sqlite.js)
         ├── PostgreSQL (src/db/postgres.js) when DATABASE_URL is set
         └── SQLite 3 (mycollegio.db) when DATABASE_URL is unset
```

## 2. Frontend Architecture
- Static HTML pages in `public/`: `index.html`, `home.html`, `dashboard.html`, `mentor-dashboard.html`, `mentor-pending.html`, `admin.html`, `predictor.html`, `counselling.html`, `hackathons.html`, `senior-connect.html`, `senior-videos.html`, `mycollegio-ai.html`.
- Shared client modules in `public/js/`:
  - `platform.js`: Centralized auth state (`MyCollegioAuth`), `authFetch()` with automatic CSRF refresh, `MyCollegioSecurity` (`escapeHtml`, `safeUrl`, `sanitizeHtml`), i18n, theme, global search, and AI widget.
  - `prd-panels.js`: Dashboard/admin operational panels (notifications, referrals, payment history, document vault, moderation).
  - `main.js`: Shared UI helpers.

## 3. Background Schedulers (`server.js`)
- `dataIntegrationService.startScheduler(SYNC_INTERVAL_HOURS * 60)`
- `opportunityDiscoveryService.startScheduler(SYNC_INTERVAL_HOURS)`
- `announcementsService.startScheduler(SYNC_INTERVAL_HOURS || 12)`
- External cron endpoint: `GET/POST /api/cron/sync-opportunities` (protected by `CRON_SECRET` or admin session).
