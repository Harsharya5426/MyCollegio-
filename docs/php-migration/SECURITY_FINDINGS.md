# MyCollegio — Consolidated Security Findings (Final)

## Fixed & Verified Controls
1. **Email + Password Only Authentication (Google OAuth Removed):** `GoogleTokenVerifier.php`, `/api/auth/google`, `/api/auth/google/config`, and frontend Google Sign-In UI were completely removed; `google_id` column in `users` is retained as legacy/unused without altering user records. Verified in `Suite 19`.
2. **Transactional Coupon Reservation, Razorpay Refund & Service Verification:** `PaymentsController::createOrder()` enforces authoritative server-side pricing and reserves global/per-user coupon capacity before Razorpay HTTP; `verifyPayment()` and `PlatformController::verifyServicePurchase()` bind `order_id`, `status === 'captured'`, `amount`, and `currency`; `refundPayment()` verifies Razorpay Refunds API outside DB transactions (restoring coupon capacity only on confirmed full refunds). Verified in SQLite Suites `20-22` and `6/6` MariaDB concurrency suites.
3. **Fail-Closed Environment & Secrets:** `Env::validateProduction()` fails closed on missing `APP_ENV`/`NODE_ENV` or weak/default secrets; enforced on `api_router.php`, `page_guard.php`, `sync_opportunities.php`, and `sync_announcements.php`.
4. **Session, CSRF, RBAC & File Containment:** `PASSWORD_BCRYPT` (cost 12), idle timeout revocation, double-submit CSRF, server-side dashboard HTML guard (`page_guard.php`), `basename()`/`realpath()` containment, and raw-body HMAC-SHA256 Razorpay webhooks.

## Open Findings (Non-Code / Pre-Cutover)
1. **MEDIUM — `166/226` Active Implemented Endpoints Lack Direct Automated Execution Tests:** `219/220` legacy routes + `7` PHP additions/aliases are mapped (`POST /api/auth/google` intentionally decommissioned), syntax-checked, and `60` are directly tested (`40` on `10.4.32-MariaDB`).
2. **LOW — Unverified MilesWeb Hosting Environment:** `11.4.14-MariaDB`, Apache `mod_rewrite`, PHP 8.2 CLI path, and live external provider sandboxes await hosting verification upon approved deployment.
