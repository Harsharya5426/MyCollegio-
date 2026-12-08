# MyCollegio — Consolidated Security Findings (Final)

## Fixed & Verified Controls
1. **Cryptographic Google ID-Token Verification:** `GoogleTokenVerifier.php` verifies RS256 signature via Google JWKS (`ext-openssl`), `iss`, `aud`, `exp`, `iat`, and `email_verified === true`; `AuthController::googleLogin()` and `public/index.html` require a verified token and ignore client-supplied email/role claims.
2. **Atomic Coupon Redemption:** `PaymentsController::captureOrderAtomic()` uses InnoDB `FOR UPDATE` row locks + atomic conditional `UPDATE` inside `Database::transaction()`, verified with genuine multi-process concurrency tests on `10.4.32-MariaDB`.
3. **Fail-Closed Environment & Secrets:** `Env::validateProduction()` fails closed on missing `APP_ENV`/`NODE_ENV` or weak/default secrets; enforced on `api_router.php`, `page_guard.php`, `sync_opportunities.php`, and `sync_announcements.php`.
4. **Session, CSRF, RBAC & File Containment:** `PASSWORD_BCRYPT` (cost 12), idle timeout revocation, double-submit CSRF, server-side dashboard HTML guard (`page_guard.php`), `basename()`/`realpath()` containment, and raw-body HMAC-SHA256 Razorpay webhooks.

## Open Findings (Non-Code / Pre-Cutover)
1. **MEDIUM — `163/221` Implemented Endpoints Lack Direct Automated Execution Tests:** All `221/221` endpoints are route-mapped and syntax-checked, `58` are directly tested (`40` on `10.4.32-MariaDB`).
2. **LOW — Unverified MilesWeb Hosting Environment:** `11.4.14-MariaDB`, Apache `mod_rewrite`, PHP 8.2 CLI path, and live external provider sandboxes await hosting verification upon approved deployment.
