# MyCollegio — Security Audit Summary

## 1. Controls Already Implemented & Verified
- **Session & Cookie Security (`src/routes/auth.js`, `src/middleware/auth.js`):**
  - `mc_session` cookie uses `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS requests.
  - `mc_token` has been removed from `localStorage` across all `public/*.html` and `public/js/*.js` files.
  - Stateful session revocation & idle timeout enforced in `user_sessions`.
- **CSRF Protection (`src/middleware/auth.js`):**
  - Double-submit `mc_csrf` cookie + `X-CSRF-Token` header verified against session CSRF hash on `POST/PUT/PATCH/DELETE`.
- **CORS (`server.js`):**
  - Explicit origin allowlist (`ALLOWED_ORIGINS`/`CORS_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL`), `Vary: Origin`, `403` JSON rejection for unauthorized origins, and CORS header preservation on `4xx`/`5xx` errors.
- **Authorization & IDOR Prevention:**
  - `requireAuth` enforced on `/api/colleges/saved`, `/api/ai/*`, `/api/payments/*`, `/api/counselling-services/purchase/verify`, and `/api/admin/*`.
- **Payment Security (`src/services/payment_service.js`, `src/routes/payments.js`):**
  - Timing-safe HMAC-SHA256 verification (`crypto.timingSafeEqual`) on live captures and `/api/payments/webhook`.
- **Startup Secret Guard (`src/config/env.js`):**
  - `validateEnv()` refuses production startup if `APP_SECRET` < 32 chars, `CORS_ORIGINS` is empty, or `PAYMENT_PROVIDER=mock` without explicit override.

## 2. Remaining Risks / Pre-Launch Items
- **Distributed Rate Limiting:** Currently using in-memory `Map` fallback (`UPSTASH_REDIS_REST_*` not configured).
- **CSP `'unsafe-inline'`:** Retained in `script-src` because HTML pages use inline `<script>` blocks and `onclick` handlers.
- **Dependency Advisory:** 1 high-severity advisory in `tar` (transitive build-time dependency of `sqlite3`/`node-gyp`).
- **Live Razorpay Keys:** `PAYMENT_KEY_ID` and `PAYMENT_KEY_SECRET` are unset (sandbox/mock mode only).
- **Apache `.htaccess`:** Not yet created for MilesWeb static/Apache deployment.
