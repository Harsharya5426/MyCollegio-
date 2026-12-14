# Staging Workflow

Follow this checklist when deploying and verifying `recovery/render-supabase` on Render staging (`https://mycollegio-staging.onrender.com`).

## 1. Pre-Deploy Checks
1. Confirm all non-payment regression suites pass locally (`node --test`).
2. Confirm no secrets or `.env` files are staged or committed (`git status -s`).
3. Confirm `NODE_ENV=staging` (or `NODE_ENV=production` with `ALLOW_MOCK_PAYMENT_IN_PROD=true`), `DATABASE_URL`, `SESSION_SECRET` (`>=32` chars), `CORS_ALLOWED_ORIGINS`, and `RUN_STARTUP_SEED=false` are set in Render.

## 2. Post-Deploy Smoke Checks (Read-Only First)
1. `GET https://mycollegio-staging.onrender.com/api/health` → expect `200 OK` (`status: "ok"`).
2. `GET https://mycollegio-staging.onrender.com/api/public/stats` → expect `200 OK` with live Supabase counts.
3. `GET https://mycollegio-staging.onrender.com/api/opportunities/sync-status` → confirm `apish` and `brabble` show `configured: true` once keys are added.

## 3. Controlled Functional Smoke Tests (Synthetic Test Accounts Only)
1. **Brevo OTP:** Register a synthetic student account on `/index.html`, confirm `delivery.email.status === 'accepted'`, verify OTP arrives in inbox, complete verification, and log in.
2. **RBAC:** Register a synthetic mentor account, confirm redirect to `/mentor-pending.html` and `403` block until approved in `/admin.html`.
3. **Storage & Avatar:** Upload, preview, replace, and delete an avatar in `/dashboard.html`; upload and download a private document.
4. **MyCollegio AI:** Open `/mycollegio-ai` while logged in and send a test prompt to verify Gemini response.
