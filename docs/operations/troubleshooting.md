# Troubleshooting

## 1. Render `GLIBC_2.38` Error on `node_sqlite3.node`
- **Symptom:** `Error: /lib/x86_64-linux-gnu/libm.so.6: version 'GLIBC_2.38' not found` at startup.
- **Cause & Fix:** Resolved by lazy-loading `sqlite3` inside `getDb()` in `src/db/sqlite.js` only when SQLite mode is active. Ensure `DATABASE_URL` is set in Render so `usePostgres()` returns `true` and never loads `sqlite3`.

## 2. Startup `FATAL: DATABASE_URL must be configured...`
- **Symptom:** Server exits immediately in `NODE_ENV=staging` or `NODE_ENV=production`.
- **Fix:** Set a valid `postgresql://...` `DATABASE_URL` in Render Dashboard → Environment. Staging/production intentionally fail fast instead of silently falling back to ephemeral SQLite.

## 3. Startup `FATAL: PAYMENT_PROVIDER=mock is not allowed in production...`
- **Symptom:** `validateEnv()` throws when `NODE_ENV=production` is set while payments are frozen.
- **Fix:** Use `NODE_ENV=staging`, or set `ALLOW_MOCK_PAYMENT_IN_PROD=true` in Render environment variables.

## 4. Opportunities Show `not_configured` on Staging
- **Symptom:** `GET /api/opportunities/sync-status` shows `APISH_API_KEY not configured` or `BRABBLE_API_KEY not configured`.
- **Fix:** Add `APISH_API_KEY` and `BRABBLE_API_KEY` in Render Dashboard → Environment. Previously cached opportunities remain visible in the meantime.

## 5. Brevo OTP Emails Not Arriving
- **Check:** Verify `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and a Brevo-verified `EMAIL_FROM_ADDRESS` are configured in Render. Check `pending_registrations.email_delivery_status` (failed deliveries are recorded as `'failed'`).
