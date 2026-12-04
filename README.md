# MyCollegio

MyCollegio is a full-stack educational technology web platform built with Node.js, Express, and vanilla HTML/CSS/JavaScript. It brings together historical college cutoff prediction, national and state counselling schedules, verified senior mentorship, competition discovery, and an admission guidance assistant backed by PostgreSQL (Supabase) or SQLite.

---

## Purpose and Objectives

Indian engineering, medical, and undergraduate applicants typically navigate fragmented portals for JoSAA, CSAB, UPTAC, JAC Delhi, MCC, and CUET counselling, alongside scattered hackathon listings and unverified peer advice. MyCollegio centralizes these workflows into a single authenticated portal:

- **Predict admission chances** using historical closing-rank archives rather than arbitrary estimates.
- **Surface verified counselling timelines and notices** from official admission authorities.
- **Connect applicants with verified campus seniors** for 1-on-1 Zoom mentorship and experience videos.
- **Aggregate active hackathons and student competitions** on a scheduled backend sync cadence with automatic deadline expiration.
- **Provide a grounded AI admission assistant** with persistent conversation history and predictor context.

---

## Target Users

- **Students / Applicants:** Candidates preparing for or participating in JEE Main, JEE Advanced, NEET UG, CUET UG, and state-level admissions.
- **Senior Mentors:** Verified college students and alumni offering 1-on-1 counselling sessions, choice-filling reviews, and campus experience videos.
- **Platform Administrators:** Staff managing mentor verification, cutoff ingestion, opportunity moderation, announcements, CMS content, and system health.

---

## Main Platform Features

- **College Predictor (`/predictor.html`, `/api/predictor/advanced`, `/api/colleges/saved`):** Evaluates ranks/scores across JoSAA, CSAB, UPTAC, JAC Delhi, MCC, and CUET categories into `Safe`, `Moderate`, and `Ambitious` tiers with year-over-year closing rank deltas and an authenticated shortlist.
- **National & State Counselling Hub (`/counselling.html`, `/api/announcements`, `/api/counselling/*`):** Displays official authority schedules, urgent deadline alerts, choice-filling case tracking, physical reporting assistance, and paid counselling service packages.
- **Hackathons & Competitions (`/hackathons.html`, `/api/opportunities`):** Aggregates listings from Brabble.ai, API.sh (Unstop), and Unstop public search on a scheduled backend sync (`SYNC_INTERVAL_HOURS`, default 12 hours), with deduplication, automatic expiry logging, search autocomplete, filters, and pagination.
- **Senior Connect & Experience Videos (`/senior-connect.html`, `/senior-videos.html`, `/api/seniors`, `/api/senior-videos`):** Supports mentor discovery, Zoom session booking, verified student reviews, and curated campus experience videos.
- **MyCollegio AI Assistant (`/mycollegio-ai.html`, `/api/ai/chat`, `/api/ai/conversations`):** Database-grounded admission and competition assistant using Google Gemini (`GEMINI_API_KEY`) with automatic local database-synthesized fallback when no external key is configured.
- **Role-Based Dashboards & Admin Console (`/dashboard.html`, `/mentor-dashboard.html`, `/admin.html`):** Separate views for students, mentors, and administrators, including document vault uploads, notification preferences, coupon/payment history, and provider sync monitoring.

---

## Technology Stack

- **Backend:** Node.js (v20+), Express 5 (`express`), `cors`
- **Database:** PostgreSQL (`pg`, compatible with Supabase) when `DATABASE_URL` is configured, with automatic SQLite 3 (`sqlite3`) fallback for local development
- **Frontend:** Static HTML5, CSS3, and modular vanilla JavaScript (`public/js/platform.js`, `public/js/main.js`, `public/js/prd-panels.js`)
- **Authentication & Security:** Salted `scrypt` password hashing, stateful `user_sessions` table, `HttpOnly` session cookies (`mc_session`), double-submit CSRF tokens (`mc_csrf` + `X-CSRF-Token`), explicit origin allowlist CORS, CSP and security headers, and rate limiting (in-memory or Upstash Redis REST)
- **External Integrations:**
  - **Email OTP:** Brevo Transactional Email API (`BREVO_API_KEY`) with mock fallback in non-production
  - **AI Assistant:** Google Gemini REST API (`GEMINI_API_KEY`)
  - **Opportunities:** Brabble.ai (`BRABBLE_API_KEY`) and API.sh (`APISH_API_KEY`)
  - **Meetings & Payments:** Zoom Server-to-Server OAuth (`zoom_service.js`) and Razorpay-compatible order/signature/webhook verification (`payment_service.js`)

---

## Application Architecture

```text
Browser (public/*.html + public/js/platform.js)
   │  credentials: 'include' (HttpOnly mc_session cookie) + X-CSRF-Token
   ▼
Express 5 Server (server.js)
   ├── Security & Auth Middleware (securityHeaders, CORS allowlist, rateLimit, optionalAuth, csrfProtect)
   ├── Route Modules (src/routes/*.js)
   ├── Business Services (src/services/*.js) ──► External APIs (Brevo, Gemini, Brabble, API.sh, Zoom)
   └── Database Layer (src/db/sqlite.js ──► src/db/postgres.js when DATABASE_URL is set, else SQLite)
```

All third-party API requests and API keys remain strictly on the backend. Frontend pages communicate exclusively with relative `/api/*` endpoints on the MyCollegio server.

---

## Project Directory Structure

```text
.
├── .env.example                 # Environment variable template
├── .github/workflows/           # Scheduled sync workflow (scheduled-sync.yml)
├── DEPLOYMENT.md                # Production deployment checklist
├── audit-events.js              # Event audit helper script
├── check-errors.js              # JS and inline HTML script syntax checker (npm run lint)
├── data_service.js              # Legacy/shared data utilities
├── package.json                 # Dependencies and npm scripts
├── server.js                    # Express application entry point and schedulers
├── supabase_schema.sql          # PostgreSQL / Supabase schema definition
├── vercel.json                  # Vercel cron configuration
├── zoom_service.js              # Zoom meeting integration helper
├── public/                      # Static frontend pages, stylesheets, scripts, and assets
│   ├── css/style.css
│   ├── js/                      # platform.js, main.js, prd-panels.js
│   └── *.html                   # index, home, dashboard, predictor, counselling, hackathons, etc.
├── scripts/
│   └── create-dev-admin.js      # Local development admin account bootstrap script
├── src/
│   ├── config/env.js            # Environment loader and production validation
│   ├── db/                      # sqlite.js, postgres.js, supabase.js, seed_admissions_data.js
│   ├── middleware/              # auth.js, rbac.js, security.js, audit.js
│   ├── routes/                  # Modular Express routers (/api/auth, /api/ai, /api/predictor, etc.)
│   └── services/                # Business logic and external API integrations
├── storage/documents/           # Local document upload directory (.gitkeep tracked)
└── tests/                       # Node test suites (unit, integration, security, and E2E)
```

---

## Prerequisites

- **Node.js:** v20.0.0 or higher (`AbortSignal.timeout`, native `fetch`, and `node --test` support)
- **npm:** v9+ (included with Node.js)
- **Database:** None required for local development (SQLite is embedded); PostgreSQL / Supabase `DATABASE_URL` recommended for production

---

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Harsharya5426/MyCollegio-.git
   cd MyCollegio-
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your local environment file:
   ```bash
   cp .env.example .env
   ```

---

## Local Development Setup

Start the server in development mode:

```bash
npm start
```

The application boots on `http://localhost:3000` (or the port specified in `PORT`). On startup, `initDB()` initializes the database schema, seeds baseline admissions/counselling records if empty, and starts the background sync schedulers.

To create a local administrator account for testing `/admin.html`:

```bash
node scripts/create-dev-admin.js
```

---

## Environment Variable Configuration

Copy `.env.example` to `.env` and configure values as needed. Key variables in `src/config/env.js`:

| Variable | Description | Default / Requirement |
|---|---|---|
| `PORT` | HTTP server port | `3000` |
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | `development` |
| `SESSION_SECRET` / `APP_SECRET` | HMAC/session signing secret | Required (≥ 32 chars) in `production` |
| `ADMIN_PASSCODE` | Passcode for `/api/auth/role-upgrade` admin elevation | Required in `production` |
| `FRONTEND_URL` / `BACKEND_URL` | Canonical application URLs | `http://localhost:3000` |
| `ALLOWED_ORIGINS` / `CORS_ORIGINS` | Comma-separated allowed browser origins | Required in `production` |
| `DATABASE_URL` | PostgreSQL connection string (Supabase) | Optional (falls back to SQLite) |
| `SQLITE_PATH` | Local SQLite database file path | `./mycollegio.db` |
| `EMAIL_PROVIDER` | `brevo` or `mock` | `brevo` if `BREVO_API_KEY` set, else `mock` |
| `BREVO_API_KEY` | Brevo transactional email API key | Required for live Email OTP |
| `EMAIL_FROM_ADDRESS` | Verified sender email address in Brevo | Required when `EMAIL_PROVIDER=brevo` |
| `GEMINI_API_KEY` | Google Gemini API key | Optional (local DB synthesizer fallback) |
| `PAYMENT_PROVIDER` | `razorpay` or `mock` | `mock` in dev; non-mock required in `production` |
| `PAYMENT_KEY_ID` / `PAYMENT_KEY_SECRET` | Payment gateway credentials | Required in `production` |
| `PAYMENT_WEBHOOK_SECRET` | HMAC secret for `/api/payments/webhook` | Required in `production` |
| `BRABBLE_API_KEY` / `APISH_API_KEY` | Opportunity discovery provider keys | Optional |
| `CRON_SECRET` | Shared secret for `/api/cron/sync-opportunities` | Required for external cron triggers |
| `SYNC_INTERVAL_HOURS` | Opportunity & announcement sync interval | `12` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional distributed rate limiter store | Optional (in-memory `Map` fallback) |

---

## Database Setup

- **Local SQLite (Default):** Automatically created at `SQLITE_PATH` (`./mycollegio.db`) on first boot. No manual migration step is needed.
- **PostgreSQL / Supabase:**
  1. Provision a PostgreSQL database (e.g., Supabase).
  2. Apply `supabase_schema.sql` to create the required tables.
  3. Set `DATABASE_URL` (and optionally `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) in `.env`.
  4. `src/db/sqlite.js` automatically routes queries through `src/db/postgres.js` when `DATABASE_URL` is present.

---

## API Overview

| Prefix | Purpose |
|---|---|
| `/api/health`, `/api/public/stats` | Health check and public database counters |
| `/api/auth/*` | Registration, Email OTP verification, login, logout, `/me`, `/csrf`, role upgrade |
| `/api/predictor/*`, `/api/colleges/saved` | College cutoff prediction and authenticated student shortlist |
| `/api/announcements/*` | Official counselling notices and authority schedules |
| `/api/opportunities/*`, `/api/competitions/*` | Cached hackathon/competition search, filters, and scheduled sync |
| `/api/ai/*`, `/api/chat` | Authenticated AI counselling assistant and persistent conversations |
| `/api/seniors/*`, `/api/mentor-reviews/*`, `/api/senior-videos/*` | Senior mentorship profiles, bookings, reviews, and videos |
| `/api/counselling/*`, `/api/counselling-services/*`, `/api/choice-filling/*` | Counselling packages, choice-filling requests, and reporting assistance |
| `/api/payments/*`, `/api/coupons/validate` | Order creation, HMAC verification, webhook handler, and payment history |
| `/api/documents/*`, `/api/notifications/*`, `/api/search` | Document vault, user notifications, and global search |
| `/api/admin/*`, `/api/integration/*` | Role-restricted admin management, sync controls, and monitoring |

---

## Authentication and Security Overview

- **Cookie-Based Sessions:** Authentication uses `HttpOnly`, `SameSite=Lax` cookies (`mc_session`) backed by the `user_sessions` table, with `Secure` enabled automatically on HTTPS requests. Authentication tokens are not stored in `localStorage`.
- **CSRF Protection:** State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) under cookie-authenticated sessions require an `X-CSRF-Token` header matching the `mc_csrf` cookie and the session's stored CSRF hash (`csrfProtect` in `src/middleware/auth.js`).
- **CORS Policy:** An explicit origin allowlist (`ALLOWED_ORIGINS` / `CORS_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL`) is enforced with `credentials: true` and `Vary: Origin`. Localhost/127.0.0.1 wildcard matching is disabled in `production`.
- **Payment Security:** Live payment captures and `/api/payments/webhook` verify HMAC-SHA256 signatures using `crypto.timingSafeEqual`.
- **Rate Limiting & Headers:** Security headers (including `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`) and per-route rate limiting (`src/middleware/security.js`) are applied across `/api`.

---

## Testing Instructions

Run the syntax/static checker across all `.js` files and inline HTML scripts:

```bash
npm run lint
```

Run the core test suite:

```bash
npm test
```

Run targeted security, CORS, and authentication end-to-end suites:

```bash
node tests/auth_redirect_loop.test.js
node tests/shared_otp_csrf.test.js
node tests/predictor_csrf_e2e.test.js
node tests/security_hardening.test.js
node tests/cors_proxy_e2e.test.js
```

---

## Build Instructions

MyCollegio serves static HTML/CSS/JS directly from `public/` without a separate frontend bundler or compilation step. Before deploying or releasing, verify code syntax and tests:

```bash
npm ci --omit=dev   # For production dependency installation
npm run lint
```

---

## Deployment Information

See [DEPLOYMENT.md](./DEPLOYMENT.md) for production environment requirements, HTTPS reverse proxy guidance, database backup practices, and 12-hour cron synchronization setup (`vercel.json` or `.github/workflows/scheduled-sync.yml`).

---

## Troubleshooting

- **`FATAL: APP_SECRET/SESSION_SECRET must be set...` on startup:** Ensure `NODE_ENV=production` is paired with a random `APP_SECRET` of at least 32 characters, non-empty `ALLOWED_ORIGINS`/`CORS_ORIGINS`, and configured payment variables.
- **`403 Invalid or missing CSRF token`:** Ensure browser requests include `credentials: 'include'` and fetch `/api/auth/csrf` (handled automatically by `window.MyCollegioAuth.authFetch()` in `public/js/platform.js`).
- **CORS rejection (`403 Origin not allowed by CORS policy`):** Add the exact frontend origin (scheme + host + port, no trailing slash) to `ALLOWED_ORIGINS` / `CORS_ORIGINS`.
- **Port already in use (`EADDRINUSE`):** Stop any existing `node server.js` process or set a different `PORT` in `.env`.

---

## Contribution Guidelines

1. Keep `.env`, local `.db` files, and runtime logs uncommitted.
2. Route all authenticated frontend requests through `MyCollegioAuth.authFetch()` so cookies and CSRF headers are attached consistently.
3. Run `npm run lint` and relevant test suites in `tests/` before submitting changes.
