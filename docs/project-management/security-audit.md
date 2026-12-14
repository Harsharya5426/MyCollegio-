# Security Audit Summary

*(Consolidated from root `SECURITY_AUDIT.md` and updated for `recovery/render-supabase`.)*

## Controls Implemented & Verified
- **Session & Cookie Security (`src/routes/auth.js`, `src/middleware/auth.js`):**
  - `mc_session` cookie uses `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS requests (`trust proxy = 1`).
  - `mc_token` is not stored in `localStorage` across `public/*.html` and `public/js/*.js`.
  - Stateful session revocation & idle timeout enforced in `user_sessions`.
- **CSRF Protection (`src/middleware/auth.js`):**
  - Double-submit `mc_csrf` cookie + `X-CSRF-Token` header verified on cookie-authenticated mutations.
- **CORS (`server.js`):**
  - Explicit origin allowlist (`CORS_ALLOWED_ORIGINS`), `Vary: Origin`, `403` JSON rejection for unauthorized origins, and CORS headers preserved on `4xx`/`5xx` errors.
- **Authorization & IDOR Prevention:**
  - `requireAuth` enforced on `/api/colleges/saved`, `/api/ai/*`, `/api/documents/*`, `/api/senior-videos/upload`, `/api/admin/*`, and `/api/auth/profile/avatar`.
  - Newly registered mentors remain `approval_status = 'pending'` (`403 MENTOR_PENDING_APPROVAL`) until admin approval.
  - Private documents are stored in Supabase `documents` (`public: false`) with cross-account IDOR blocked (`403`).
- **Startup Guards (`src/config/env.js`, `src/db/sqlite.js`):**
  - `validateEnv()` refuses `production` startup if `SESSION_SECRET` < 32 chars or `CORS_ALLOWED_ORIGINS` is empty.
  - `usePostgres()` fails fast in `staging`/`production` if `DATABASE_URL` is missing/malformed.

## Remaining Security Notes
- **In-Memory Rate Limiting:** Uses in-memory `Map` fallback (`300 req/min` on `/api`) when Redis is unset.
- **CSP `'unsafe-inline'`:** Retained in `script-src` for existing inline HTML scripts/handlers.
- **Dependency Advisory:** 1 high-severity advisory in `tar` (transitive build-time dependency of `sqlite3`/`node-gyp`).
