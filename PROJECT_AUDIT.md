# MyCollegio — Project Audit

## 1. Executive Summary
MyCollegio is an existing full-stack Node.js (Express 5) web application serving static HTML/CSS/JS pages from `public/` and modular REST APIs under `/api/*` (`src/routes/`, `src/services/`). It supports PostgreSQL (via `DATABASE_URL` / Supabase) and local SQLite 3 fallback.

## 2. Technology Stack & Dependencies (`package.json`)
- **Runtime:** Node.js 20+ (CommonJS)
- **Production Dependencies (`5` direct):**
  - `express` (`^5.2.1`) — HTTP server, routing, static file serving
  - `cors` (`^2.8.6`) — Origin-allowlist CORS middleware
  - `pg` (`^8.23.1`) — PostgreSQL client (`src/db/postgres.js`)
  - `sqlite3` (`^6.0.1`) — Local SQLite fallback (`src/db/sqlite.js`, native C++ addon)
  - `@supabase/supabase-js` (`^2.120.0`) — Supabase client (`src/db/supabase.js`)
- **Vulnerability Scan (`npm audit --omit=dev`):** 1 high-severity advisory (`tar`, transitive build-time dependency of `sqlite3`/`node-gyp`).

## 3. Completion Status
- **Completed & Verified Locally:**
  - Authentication & RBAC (`scrypt` passwords, `HttpOnly` `mc_session` cookies, double-submit `mc_csrf` + `X-CSRF-Token`, Brevo Email OTP, pending registration isolation)
  - College Predictor (`/predictor.html`, `/api/predictor/advanced`, authenticated shortlist `/api/colleges/saved`)
  - Counselling Hub & Official Announcements (`/counselling.html`, `/api/announcements`, `/api/counselling/*`)
  - Hackathons & Competitions (`/hackathons.html`, `/api/opportunities`, Brabble.ai + API.sh + Unstop sync & expiry logs)
  - Senior Connect & Experience Videos (`/senior-connect.html`, `/senior-videos.html`, Zoom integration)
  - MyCollegio AI Assistant (`/mycollegio-ai.html`, `/api/ai/*`, Gemini + local DB synthesizer fallback)
  - Admin Console (`/admin.html`, `/api/admin/*`, `/api/integration/*`)
  - Security & CORS hardening (`npm run lint`: 0 errors; E2E auth, CSRF, CORS, and security tests passing)
- **Partially Completed / Pending Production Setup:**
  - Live Razorpay keys (`PAYMENT_KEY_ID` and `PAYMENT_KEY_SECRET` are empty; currently in `mock` mode)
  - Distributed Redis rate limiting (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` unset; using in-memory `Map` fallback)
  - Production hosting (no live host deployed yet; `justbineco.com` in MilesWeb belongs to another site and must not be touched)
  - Custom domain, DNS, SSL, and MySQL/MariaDB vs external PostgreSQL decision for MilesWeb Premium
