# MyCollegio — Consolidated Security Findings

> Tracks security controls, resolved findings, and open risks across the PHP 8.2 + MariaDB migration.

## Resolved Controls (Pre-Phase 0 / Foundation)
1. **MariaDB Schema Alignment:** Aligned `user_sessions` (`token_jti`, `last_activity_at`), `pending_registrations`, `documents`, `seniors`, `chat_conversations`, `ai_interactions`, `opportunities`, and `opportunity_expiry_audit_logs` to `database/schema.sql`.
2. **Server-Side Dashboard HTML Guard:** Added `php-app/public/page_guard.php` + `.htaccess` rewrite intercepting direct `.html` and clean-URL dashboard routes via `AuthMiddleware::checkDashboardAccess()`.
3. **Session Idle Timeout & Revocation:** `AuthMiddleware::resolveUser()` enforces `ADMIN_IDLE_MINUTES` (30m) and `SESSION_IDLE_MINUTES` (120m / 30d remember-me) and revokes expired sessions.
4. **Password Recovery & Legacy `scrypt` Path:** Implemented Brevo-backed `forgot-password` / `reset-password` with non-enumerating responses, 60s cooldown, atomic single-use `password_reset_tokens`, session revocation, and `PASSWORD_BCRYPT` (cost 12) upgrade.
5. **Admin Login & 2FA:** Implemented `two_factor_challenges` (5m TTL, 5-attempt cap, atomic `verified = 0` consumption) and `login_activity_logs` / `audit_logs` persistence.
6. **Razorpay Webhook Persistence:** `PlatformController::paymentWebhook()` validates raw-body HMAC-SHA256 in constant time (`hash_equals`), persists `payments` & `service_purchases` inside `Database::transaction()`, and blocks out-of-order downgrades.

## Open Security Items (Scheduled by Phase)
1. **Unported Protected Endpoints (Phase 4 & 8):** 164 Node.js endpoints (including `GET /api/documents/:id/download`, `GET /api/senior-videos/stream/:filename`, `/api/admin/*`, `/api/payments/create-order`, `/api/payments/:id/refund`) are not yet ported to PHP.
2. **Google OAuth `idToken` Enforcement (Phase 3/5):** Both Node.js and PHP accept `{ email }` when `idToken` is omitted by `public/index.html`; enforcing signed Google ID tokens requires frontend coordination.
3. **Live MariaDB & Apache `.htaccess` Verification (Phase 1 & 2):** Must verify `mod_rewrite` protection and `pdo_mysql` strict-mode behavior on local Apache + MariaDB.
4. **`.env.example` Sanitization (Phase 0):** Replaced MilesWeb-specific DB/user names and IP comment with generic placeholders before committing to `migration-php`.
