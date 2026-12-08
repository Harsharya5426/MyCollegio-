# Security

## Authentication & Sessions

- **Password Hashing:** `src/services/auth_service.js` hashes passwords using Node `crypto.scryptSync` with per-user random salts (`salt:hex`).
- **Pending Registrations:** New registrations are stored in `pending_registrations` until Email OTP verification via Brevo succeeds. Terms & Conditions acceptance is enforced server-side.
- **Sessions & Cookies:** `mc_session` is stored as an `HttpOnly`, `SameSite=Lax` cookie (`Secure` enabled automatically on HTTPS requests) backed by `user_sessions` for server-side revocation and idle timeout checks. Auth tokens are not stored in `localStorage`.

## CSRF, CORS & Headers

- **CSRF Protection:** `csrfProtect()` (`src/middleware/auth.js`) enforces double-submit validation (`X-CSRF-Token` header matching `mc_csrf` cookie and session CSRF hash) on cookie-authenticated `POST`, `PUT`, `PATCH`, and `DELETE` requests.
- **CORS:** `server.js` enforces an explicit origin allowlist (`CORS_ALLOWED_ORIGINS` / `ALLOWED_ORIGINS` / `CORS_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL`, `APP_URL`), responds to `OPTIONS` preflight with `204`, rejects disallowed origins with `403`, and preserves CORS headers on `4xx`/`5xx` responses for allowed origins.
- **HTTP Headers:** `securityHeaders()` (`src/middleware/security.js`) sets `Content-Security-Policy` (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy`.

## API, Payments & Rate Limiting

- **Authorization:** Protected endpoints (`saved_colleges`, `/api/ai/*`, `/api/payments/*`, `/api/documents/*`, `/api/admin/*`) enforce `requireAuth`, role checks, and resource ownership checks to prevent IDOR.
- **Payment Verification:** `src/services/payment_service.js` and `POST /api/payments/webhook` verify HMAC-SHA256 signatures using `crypto.timingSafeEqual`.
- **Rate Limiting:** `rateLimit()` (`src/middleware/security.js`) supports Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) with a bounded in-memory `Map` fallback.
- **Secrets:** `.env` and `*.db` files are excluded by `.gitignore`. Never place API keys or database credentials in `public/`.
