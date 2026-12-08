# API Reference

All endpoints are served under `/api/*`. Cookie-authenticated `POST`, `PUT`, `PATCH`, and `DELETE` requests require an `X-CSRF-Token` header matching the `mc_csrf` cookie (automatically handled by `window.MyCollegioAuth.authFetch()` in `public/js/platform.js`).

## Health & Public Metrics

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server health and timestamp |
| `GET` | `/api/public/stats` | Public | Database counts for colleges, cutoffs, competitions, authorities, and seniors |

## Authentication (`/api/auth`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/auth/csrf` | Public | Issues/returns `mc_csrf` token |
| `POST` | `/api/auth/register`, `/register/student`, `/register/mentor` | Public | Stores pending registration and sends Brevo Email OTP |
| `POST` | `/api/auth/verify-registration-otp`, `/resend-registration-otp` | Public | Verifies Email OTP and activates permanent account |
| `POST` | `/api/auth/login`, `/logout` | Public / Session | Password verification (`scrypt`), issues or revokes `mc_session` |
| `GET` | `/api/auth/me` | Required | Returns current authenticated user profile |
| `POST` | `/api/auth/role-upgrade` | Required | Upgrades role (`senior` or `admin` with `ADMIN_PASSCODE`) |

## College Predictor & Shortlist

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/predictor/advanced` | Public (CSRF if authed) | Predicts `Safe`, `Moderate`, and `Ambitious` colleges from cutoff archives |
| `GET` | `/api/colleges/saved` | Required | Lists authenticated user's saved shortlist |
| `POST` | `/api/colleges/saved` | Required | Adds a college/branch to authenticated user's shortlist |
| `DELETE` | `/api/colleges/saved/:id` | Required (Owner/Admin) | Removes a shortlist entry |

## AI Assistant (`/api/ai`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET`, `POST` | `/api/ai/conversations` | Required | Lists or creates persistent chat threads |
| `GET`, `DELETE` | `/api/ai/conversations/:id` | Required | Reads or deletes a user's chat thread |
| `POST` | `/api/ai/chat`, `/api/chat` | Required | Queries Gemini (or local DB synthesizer fallback) |
| `POST` | `/api/ai/feedback` | Required | Submits response quality feedback |

## Opportunities, Counselling & Payments

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/opportunities`, `/api/hackathons`, `/api/competitions` | Public | Cached opportunities with search, filters, and pagination |
| `GET` | `/api/announcements` | Public | Official counselling notices and schedules |
| `POST` | `/api/payments/create-order`, `/api/payments/verify` | Required | Creates payment order and verifies capture |
| `GET` | `/api/payments/history` | Required | Lists authenticated user's payment transactions |
| `POST` | `/api/payments/webhook` | Webhook HMAC | Verifies `x-razorpay-signature` with `PAYMENT_WEBHOOK_SECRET` |
| `POST` | `/api/counselling-services/purchase/verify` | Required | Verifies counselling package payment |
| `GET`, `POST` | `/api/cron/sync-opportunities` | Admin or `x-cron-secret` | Triggers scheduled opportunity sync |
| `*` | `/api/admin/*`, `/api/integration/*` | Admin Roles | Monitoring, provider sync, mentor/video moderation |

## Error Format

Errors return JSON `{ "success": false, "error": "<message>" }` with standard HTTP codes (`400`, `401`, `403`, `404`, `429`, `500`).
