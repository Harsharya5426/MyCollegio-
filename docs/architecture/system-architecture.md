# System Architecture

MyCollegio is a full-stack **Node.js + Express 5** web application backed by **Supabase PostgreSQL & Storage** and hosted on **Render**.

## High-Level Request Flow
```text
Browser (public/*.html + public/js/*.js)
   │  Relative /api/* calls with credentials: 'include' + X-CSRF-Token
   ▼
Express 5 Server (server.js) [trust proxy = 1]
   ├── securityHeaders & rateLimit (src/middleware/security.js)
   ├── Explicit CORS Allowlist (server.js)
   ├── optionalAuth & csrfProtect (src/middleware/auth.js)
   ├── Protected Dashboard HTML Guards (/student-dashboard, /mentor-dashboard, /admin-dashboard)
   ├── Static Frontend (public/)
   ├── Route Modules (src/routes/*.js — 22 routers)
   ├── Service Layer (src/services/*.js — 14 services)
   │     ├── Brevo Transactional Email API (otp_delivery_service.js)
   │     ├── Google Gemini API (ai_service.js)
   │     ├── Brabble.ai & API.sh (opportunity_discovery_service.js + hackathons_cache_service.js)
   │     ├── Official Announcements Scraper (announcements_service.js)
   │     ├── Data Integration Sources (data_integration_service.js)
   │     ├── Zoom Server-to-Server OAuth (zoom_service.js)
   │     └── Payments [FROZEN] (payment_service.js)
   └── Database & Storage Abstraction
         ├── Supabase PostgreSQL (src/db/postgres.js) when DATABASE_URL is set
         ├── Supabase Storage (src/db/supabase.js: private `documents`, public `avatars`)
         └── Lazy-loaded SQLite 3 (src/db/sqlite.js) for local dev & isolated tests
```

## Key Design Principles
1. **No Frontend Secrets:** All API keys (`BREVO_API_KEY`, `GEMINI_API_KEY`, `BRABBLE_API_KEY`, `APISH_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) remain strictly server-side.
2. **Domain Independence:** Frontend pages use relative `/api/*` paths; hostnames and CORS origins are configured via environment variables.
3. **Resilient Fallbacks:** Missing `GEMINI_API_KEY` falls back to the local DB-grounded synthesizer; failing external opportunity/announcement APIs preserve previously cached records.

See also: [Backend Architecture](backend-architecture.md) · [Frontend Architecture](frontend-architecture.md) · [Database Architecture](database-architecture.md)
