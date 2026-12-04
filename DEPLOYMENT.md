# MyCollegio Deployment Guide

## 1. Prerequisites

- Node.js 20+
- PostgreSQL (e.g., Supabase via `DATABASE_URL` and `supabase_schema.sql`) for production, or SQLite (`SQLITE_PATH`) for single-instance/local setups
- HTTPS termination via reverse proxy (Nginx, Caddy, Cloudflare, or managed PaaS TLS)

## 2. Production Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting provider's dashboard) before starting with `NODE_ENV=production`. The server validates required production settings in `src/config/env.js` and refuses to boot if critical values are missing:

- `NODE_ENV=production`
- `APP_SECRET` / `SESSION_SECRET`: Cryptographically strong random string (at least 32 characters)
- `ADMIN_PASSCODE`: Strong administrator verification passcode
- `FRONTEND_URL` & `BACKEND_URL`: Canonical HTTPS URLs for your deployment
- `ALLOWED_ORIGINS` / `CORS_ORIGINS`: Comma-separated production origins (e.g. `https://mycollegio.in,https://www.mycollegio.in`)
- `DATABASE_URL`: PostgreSQL connection string (recommended for production)
- `PAYMENT_PROVIDER`: Live gateway provider (e.g., `razorpay`; `mock` is blocked in production unless `ALLOW_MOCK_PAYMENT_IN_PROD=true`)
- `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`: Gateway credentials and webhook HMAC secret
- `CRON_SECRET`: Shared secret for external scheduled sync requests (`x-cron-secret` header)
- `SYNC_INTERVAL_HOURS=12`
- Optional integrations: `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `GEMINI_API_KEY`, `BRABBLE_API_KEY`, `APISH_API_KEY`, `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`

## 3. Starting the Application

```bash
npm ci --omit=dev
npm run lint
npm start
```

In `production`, `/api/auth/demo-login` is disabled (`403`), session cookies (`mc_session`) enforce `HttpOnly` + `Secure` (over HTTPS) + `SameSite=Lax`, and all `/api/admin/*` and `/api/integration/*` administrative routes require authenticated admin roles.

## 4. Automated Sync & External Cron

- On boot, `server.js` runs `refreshDeadlineStatuses()` and starts internal schedulers at `SYNC_INTERVAL_HOURS` (default 12 hours).
- For serverless or multi-instance deployments, configure `.github/workflows/scheduled-sync.yml` (with `MYCOLLEGIO_APP_URL` and `CRON_SECRET` secrets) or `vercel.json` so `/api/cron/sync-opportunities` runs on schedule.

## 5. Backups & Monitoring

- Schedule automated PostgreSQL backups (`pg_dump` or Supabase managed backups) or daily snapshots of `mycollegio.db`.
- Monitor `GET /api/health` publicly and `GET /api/admin/monitoring` / `GET /api/admin/system-health` from an authenticated admin session.
