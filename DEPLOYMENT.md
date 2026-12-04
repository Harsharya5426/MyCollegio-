# MYCOLLEGIO Deployment Guide

## 1. Prerequisites
- Node.js 20+
- SQLite3 (built-in local persistence at `SQLITE_PATH`) or Supabase PostgreSQL (`supabase_schema.sql`)
- Reverse proxy with HTTPS (Nginx, Caddy, Cloudflare, or managed PaaS TLS)

## 2. Production Environment Variables
Copy `.env.example` to `.env` and set required secrets before starting:
- `NODE_ENV=production`
- `APP_SECRET`: Cryptographically strong random 64-char secret (server refuses fallback secret in `production`)
- `ADMIN_PASSCODE`: Strong administrator verification passcode (required for admin role upgrades)
- `CORS_ORIGINS`: Comma-separated production origins (e.g. `https://mycollegio.in,https://www.mycollegio.in`)
- `CRON_SECRET`: Shared secret for external 12-hour cron webhook triggers (`x-cron-secret` header)
- `SYNC_INTERVAL_HOURS=12`
- Optional keys: `GEMINI_API_KEY`, `BRABBLE_API_KEY`, `APISH_API_KEY`, `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`

## 3. Starting the Application
```bash
npm install
npm run lint
npm test
npm start
```
In production (`NODE_ENV=production`), `/api/auth/demo-login` is automatically disabled (`403`), session cookies (`mc_session`) enforce `HttpOnly` + `Secure` + `SameSite=Lax`, and all `/api/admin/*` and `/api/integration/*` administrative endpoints require authenticated admin roles.

## 4. Automated 12-Hour Sync & External Cron
- On boot, the server runs `refreshDeadlineStatuses()` (marking expired competitions inactive) and schedules both `opportunityDiscoveryService` and `dataIntegrationService` at `SYNC_INTERVAL_HOURS` (default 12 hours).
- For serverless or multi-instance environments, enable `.github/workflows/scheduled-sync.yml` with `MYCOLLEGIO_APP_URL` and `CRON_SECRET` repository secrets so `/api/opportunities/refresh` executes every 12 hours (`0 */12 * * *`).

## 5. Backups & Monitoring
- Schedule daily snapshots of `mycollegio.db` (or PostgreSQL `pg_dump` if using Supabase).
- Monitor `GET /api/health`, `GET /api/admin/monitoring`, and `GET /api/admin/system-health` from an authenticated admin session.
