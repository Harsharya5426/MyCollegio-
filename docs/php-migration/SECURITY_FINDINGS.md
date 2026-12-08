# MyCollegio — Consolidated Security Findings (Reconciled)

> Reconciled against commit `c75ee1e` + post-migration security remediation on `migration-php`.

## Resolved Controls
1. **Fail-Closed Environment & Secret Validation:** `Env::validateProduction()` now fails closed when `APP_ENV`/`NODE_ENV` is missing or invalid, rejects default/weak `< 32`-char `APP_SECRET`/`SESSION_SECRET`, and is enforced on `api_router.php`, `page_guard.php`, `sync_opportunities.php`, and `sync_announcements.php`.
2. **Hardcoded Secret Fallbacks Removed:** Removed `'mycollegio-dev-secret-do-not-use-in-prod'` from `AuthMiddleware::hashToken()`, `'dev-webhook-secret'` from `PlatformController::paymentWebhook()`, and `'admin123'` from `AuthController::roleUpgrade()`.
3. **MariaDB Schema Alignment:** Aligned `user_sessions`, `pending_registrations`, `documents`, `seniors`, `chat_conversations`, `ai_interactions`, `opportunities`, `senior_bookings`, and `opportunity_expiry_audit_logs` to `database/schema.sql`.
4. **Server-Side Dashboard HTML Guard:** `php-app/public/page_guard.php` + `.htaccess` enforce session & role checks before serving `dashboard.html`, `mentor-dashboard.html`, `admin.html`, and clean URLs.
5. **Session Idle Timeout, 2FA, CSRF & Password Recovery:** Enforces `ADMIN_IDLE_MINUTES` (30m) and `SESSION_IDLE_MINUTES` (120m), double-submit CSRF, Admin 2FA (`two_factor_challenges`), and Brevo OTP `forgot-password`/`reset-password` with all-session revocation.
6. **Razorpay Webhook Persistence & Document/Video Containment:** Raw-body HMAC-SHA256 (`hash_equals`), transactional state transitions (`payments`, `service_purchases`), and `basename()` + `realpath()` containment inside `private/storage/`.

## Open Security Findings (By Severity)
1. **MEDIUM — `163/221` Implemented Endpoints Lack Direct Automated Tests:** All `221/221` endpoints are route-mapped and syntax-checked in `Router.php`, and `58` are directly tested (`40` on live `10.4.32-MariaDB`), leaving `163` routes without direct automated execution tests.
2. **MEDIUM — Google OAuth Accepts `{ email }` When `idToken` Is Omitted:** Inherited from Node.js `auth.js` for `public/index.html` compatibility; PHP verifies `idToken` via `oauth2.googleapis.com` when supplied, but full enforcement requires frontend Google Identity Services JWT updates.
3. **MEDIUM — Coupon Usage Concurrency / Per-User Limit:** `PaymentsController::createOrder()` applies coupon discounts, and `verifyPayment()` increments `used_count`, without an atomic `WHERE used_count < usage_limit` check or `per_user_limit` enforcement during `createOrder()`.
4. **LOW — Unverified MilesWeb Hosting Runtime:** `11.4.14-MariaDB` and Apache `mod_rewrite` remain unverified until approved deployment.
