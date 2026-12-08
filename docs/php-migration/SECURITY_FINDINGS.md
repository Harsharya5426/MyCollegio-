# MyCollegio — Consolidated Security Findings (Final)

## Fixed & Verified Controls
1. **Email + Password Only Authentication (Google OAuth Removed):** `GoogleTokenVerifier.php`, `/api/auth/google`, `/api/auth/google/config`, and frontend Google Sign-In UI were completely removed; `google_id` column in `users` is retained as legacy/unused without altering user records. Verified in `Suite 19`.
2. **Transactional Coupon Reservation & Payment Reconciliation:** `PaymentsController::createOrder()` reserves global `usage_limit` and `per_user_limit` atomically in `coupon_reservations` before Razorpay HTTP calls; `captureOrderAtomic()`, `releaseOrderReservation()`, `refundPayment()`, and `paymentWebhook()` enforce atomic state transitions and durable `payment_reconciliations` (`UNIQUE(order_id, gateway_payment_id)`). Verified with `6/6` genuine multi-process concurrency suites on `10.4.32-MariaDB` and SQLite Suites `20` & `21`.
3. **Fail-Closed Environment & Secrets:** `Env::validateProduction()` fails closed on missing `APP_ENV`/`NODE_ENV` or weak/default secrets; enforced on `api_router.php`, `page_guard.php`, `sync_opportunities.php`, and `sync_announcements.php`.
4. **Session, CSRF, RBAC & File Containment:** `PASSWORD_BCRYPT` (cost 12), idle timeout revocation, double-submit CSRF, server-side dashboard HTML guard (`page_guard.php`), `basename()`/`realpath()` containment, and raw-body HMAC-SHA256 Razorpay webhooks.

## Open Findings (Non-Code / Pre-Cutover)
1. **MEDIUM — `163/220` Active Implemented Endpoints Lack Direct Automated Execution Tests:** `220/221` legacy routes are mapped in PHP (`POST /api/auth/google` intentionally decommissioned), syntax-checked, and `57` are directly tested (`40` on `10.4.32-MariaDB`).
2. **LOW — Unverified MilesWeb Hosting Environment:** `11.4.14-MariaDB`, Apache `mod_rewrite`, PHP 8.2 CLI path, and live external provider sandboxes await hosting verification upon approved deployment.
