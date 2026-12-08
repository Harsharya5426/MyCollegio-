# MyCollegio — PHP 8.2 Security & Architecture Audit

> **Scope:** Security review of `php-app/private/` against the Node.js reference controls (`src/middleware/auth.js`, `src/middleware/security.js`, `src/middleware/rbac.js`, `server.js`).

## 1. Controls Already Properly Implemented in PHP
- **Password Hashing (`PasswordService.php`):** Uses `password_hash(..., PASSWORD_BCRYPT, ['cost' => 12])` and `password_needs_rehash()`.
- **Email OTP Lifecycle (`AuthController.php` + `OtpDeliveryService.php`):**
  - Pending registrations are isolated in `pending_registrations` before creating a `users` row.
  - 6-digit OTPs are HMAC-SHA256 hashed (`AuthMiddleware::hashToken`), checked with `hash_equals()`, expire in 10 minutes, and enforce a 5-attempt limit.
  - Mock email delivery is blocked when `NODE_ENV=production`.
- **HttpOnly Cookies & CSRF Double-Submit (`AuthMiddleware.php`):**
  - `mc_session` (`HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS) and `mc_csrf` (`SameSite=Lax`).
  - `enforceCsrf()` validates `X-CSRF-Token` == `mc_csrf` == `user_sessions.csrf_token_hash` via `hash_equals()` for all mutating cookie-authenticated requests (exempting `/api/payments/webhook`).
- **SQL Injection Prevention (`Database.php`):** Uses PDO prepared statements with `PDO::ATTR_EMULATE_PREPARES => false` and `PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION`.
- **Outbound HTTP / SSRF Protection (`HttpClient.php`):** Enforces TLS (`CURLOPT_SSL_VERIFYPEER => true`, `CURLOPT_SSL_VERIFYHOST => 2`), disables redirects (`CURLOPT_FOLLOWLOCATION => false`), and supports host allowlisting (`api.brevo.com`, `generativelanguage.googleapis.com`).
- **Secret Isolation (`php-app/private/.env` + `.htaccess`):** `.env` lives outside `public/` and `.htaccess` denies `.env`, `.sql`, `.sqlite`, `.db`, `.log`, `.bak`, `.tmp`, `.ini`.
- **Security Headers & CORS (`Security.php`):** Sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, `CSP`, and explicit CORS origin allowlist (never `*` with credentials).
- **Rate Limiting (`Security.php`):** File-locked per-IP rate limiting (`api` 300/min) with `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After`.

---

## 2. Critical Security Gaps Identified (Must Fix Before Cutover)

| Severity | Finding | Location | Phase 1 Status / Remediation |
| :--- | :--- | :--- | :--- |
| **Critical** | **Dashboard HTML pages were unprotected in PHP.** `php-app/public/.htaccess` served `dashboard.html`, `mentor-dashboard.html`, `admin.html` statically. | `php-app/public/.htaccess`, `php-app/public/page_guard.php`, `AuthMiddleware.php` | **Fixed in Phase 1:** Added `page_guard.php` + `.htaccess` rewrite intercepting direct `.html` and clean-URL dashboard routes via `AuthMiddleware::checkDashboardAccess()`. |
| **Critical** | **Legacy `scrypt` users locked out with no reset flow.** Standard PHP 8.2 extensions (`ext-openssl`, `ext-sodium`) on shared hosting do not expose RFC 7914 raw `EVP_PBE_scrypt` (`N=16384,r=8,p=1`). | `PasswordService.php`, `AuthController.php` | **Fixed in Phase 2:** Implemented Brevo-backed `forgot-password` & `reset-password` with single-use hashed OTP tokens, 60s resend cooldown, atomic consumption, all-session revocation, and `bcrypt` re-hashing. |
| **High** | **No session idle timeout enforcement.** `AuthMiddleware::resolveUser()` did not check `SESSION_IDLE_MINUTES` / `ADMIN_IDLE_MINUTES`. | `AuthMiddleware.php` | **Fixed in Phase 1:** Enforced `ADMIN_IDLE_MINUTES` (30m) and `SESSION_IDLE_MINUTES` (120m / 30d remember-me) against `user_sessions.last_activity_at` and revoked expired sessions. |
| **High** | **No OTP resend throttling or `forgot-password` rate limits.** | `AuthController.php`, `Router.php` | **Fixed in Phase 2:** Added 60s resend cooldowns on registration OTP, email verification, and password reset, plus `auth` (`20/min`) and `auth_strict` (`15/min`) rate limits in `Router.php`. |
| **High** | **No session rotation on role upgrade / password reset / 2FA.** | `AuthController.php` | **Fixed in Phase 2:** Password reset revokes all `user_sessions` for the user; `role-upgrade` revokes old sessions and issues fresh session + CSRF cookies. |
| **High** | **Document download & video streaming authorization missing.** | `SecondaryController.php` | **Pending Phase 7:** Implement `GET /api/documents/:id/download` and `/api/senior-videos/stream/:filename` with ownership & path-traversal checks. |
| **High** | **Payment webhook did not persist idempotent state.** | `PlatformController.php` | **Fixed in Phase 1:** `paymentWebhook()` now parses validated Razorpay JSON (`payment.captured`, `order.paid`, `payment.failed`) inside `Database::transaction()` with state-transition idempotency & out-of-order protection. |
| **Medium** | **Admin 2FA & Audit Log table persistence.** | `Logger.php`, `AuthController.php` | **Fixed in Phase 2:** Implemented `POST /api/auth/admin/login` & `/verify-2fa` (`two_factor_challenges`), plus `Logger::loginActivity()` (`login_activity_logs`) and `Logger::audit()` (`audit_logs`). |
| **Medium** | **Zoom OAuth state & token security not yet implemented.** | Missing in `php-app/` | Port `zoom_service.js` using server-side `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` via `HttpClient` allowlisting `zoom.us` and `api.zoom.us`. |
| **Medium** | **SQL `LIMIT` interpolation in `OpportunitiesController::list()`.** `$limit` and `$offset` are cast to `(int)` (`min(100, max(1, ...))`), which is safe, but bound integers are preferred. | `OpportunitiesController.php` | Keep `(int)` bounds or bind parameters cleanly. |
