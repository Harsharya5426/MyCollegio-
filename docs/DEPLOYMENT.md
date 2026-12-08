# Deployment & Domain Migration

## Hosting Requirements

Because MyCollegio runs a persistent Express 5 server (`server.js`) with in-process `setInterval` schedulers and local `storage/documents` uploads, a persistent Node.js 20+ host (such as Render, Railway, or a VPS) paired with PostgreSQL (Supabase) is the simplest fit.

> **MilesWeb Shared Hosting Note:** Standard MilesWeb Premium shared hosting shows Node.js behind a plan upgrade and uses PHP 8.2 + MariaDB 11.4. If deploying on a shared PHP-only host without Node.js, either host the Node.js backend externally (e.g., Render) or use the isolated `migration-php` branch. Never touch unrelated existing domains or databases on a shared account.

## Production Environment Variables

In `NODE_ENV=production`, `validateEnv()` in `src/config/env.js` refuses startup unless:
- `APP_SECRET` and `SESSION_SECRET` are cryptographically random (at least 32 characters).
- `CORS_ALLOWED_ORIGINS` (or `ALLOWED_ORIGINS` / `CORS_ORIGINS`) is non-empty.
- `PAYMENT_PROVIDER` is not `mock` (unless `ALLOW_MOCK_PAYMENT_IN_PROD=true` is explicitly set for staging).
- Live `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, and non-default `PAYMENT_WEBHOOK_SECRET` are set when `PAYMENT_PROVIDER` is not `mock`.

Additional production variables:
- `DATABASE_URL` (PostgreSQL / Supabase connection URI)
- `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`, `API_BASE_URL`, `EMAIL_REDIRECT_URL`, `AUTH_CALLBACK_URL`
- `ADMIN_PASSCODE`, `CRON_SECRET`, `SYNC_INTERVAL_HOURS`
- `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`
- Optional: `GEMINI_API_KEY`, `BRABBLE_API_KEY`, `APISH_API_KEY`, `ZOOM_*`, `UPSTASH_REDIS_REST_*`

## Domain-Independent Setup & Connecting a Domain Later

No domains or `localhost` URLs are hardcoded in `public/`. All frontend calls use relative `/api/*` paths.
When connecting a new domain later:
1. Configure DNS (`A` or `CNAME`) to point to your host and enable HTTPS/TLS (AutoSSL / Let's Encrypt / managed PaaS TLS).
2. Update `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`, `CORS_ALLOWED_ORIGINS`, `EMAIL_REDIRECT_URL`, and `AUTH_CALLBACK_URL` in your host's environment settings.
3. Update `MYCOLLEGIO_APP_URL` in GitHub Actions Secrets if using `.github/workflows/scheduled-sync.yml`.
4. Restart the server. Existing database records and user accounts remain unaffected.

## Scheduled Sync & Rollback

- **Cron:** Configure `.github/workflows/scheduled-sync.yml` (`MYCOLLEGIO_APP_URL` + `CRON_SECRET`) or an external cron hitting `POST /api/cron/sync-opportunities` with `x-cron-secret`.
- **Health Checks:** `GET /api/health` (public) and `GET /api/admin/monitoring` (admin).
- **Rollback:** Keep a pre-deployment database dump (`pg_dump` / Supabase snapshot) and redeploy the previous Git commit if needed.
