# MyCollegio — Phase 1 Implementation Report (MariaDB Schema Alignment & Security Foundation)

> **Safety Confirmation:** All work was performed strictly in the local repository. No remote database, MilesWeb configuration, live `.htaccess`, `.env` / `php-app/private/.env`, Node.js implementation (`server.js`, `src/`), or `database/schema.sql` was modified, and nothing was committed or pushed.

---

## 1. Files Changed & Created
Backups of all modified files were saved outside the repository prior to editing.
1. `php-app/private/core/Logger.php` — Added `Logger::audit()` to persist structured audit events into `audit_logs` with secret redaction and safe fallback.
2. `php-app/private/middleware/AuthMiddleware.php` — Fixed `user_sessions` columns (`token_jti`, `last_activity_at`), enforced `SESSION_IDLE_MINUTES` (120m) & `ADMIN_IDLE_MINUTES` (30m) idle timeout revocation, and added centralized `checkDashboardAccess()` & `getDashboardPathForRole()`.
3. `php-app/private/controllers/AuthController.php` — Aligned `pending_registrations` (`mobile_number` validation, `terms_version`, `privacy_version`, `terms_accepted`, `terms_accepted_at`, `verification_token_hash`, `email_verified`, `expires_at`, `consumed_at`), `users` (`phone`, `target_college`, `last_login_at`), and `user_sessions` (`token_jti`, `last_activity_at`, `remember_me`), plus `Logger::audit()` calls.
4. `php-app/private/controllers/AiController.php` — Aligned `chat_conversations.domain` (replacing `domain_hint`) and `ai_interactions` (`user_email`, `detected_domain`, `prompt`, `response`, `sources_json`).
5. `php-app/private/controllers/SecondaryController.php` — Aligned `documents` (`student_email`, `stored_filename`, `size_bytes`) and added `Logger::audit()` on mentor approval.
6. `php-app/private/controllers/PlatformController.php` — Fixed `publicStats()` `seniors` query (`is_verified = 1 OR status = 'approved' OR status = 'active'`) and added transactional, idempotent, out-of-order-safe Razorpay webhook state persistence in `paymentWebhook()`.
7. `php-app/private/services/OpportunitySyncService.php` — Aligned `opportunity_expiry_audit_logs` inserts (`record_id`, `source_table`, `title`, `provider`, `registration_deadline`, `grace_period_expired_at`, `deleted_at`, `reason`), aligned `opportunities` inserts (`id`, `original_registration_url`, `registration_status`), and enforced explicit UTC parsing.
8. `php-app/public/page_guard.php` *(New)* & `php-app/public/.htaccess` — Added server-side session & role protection for `/student-dashboard(.html)`, `/mentor-dashboard(.html)`, `/admin-dashboard(.html)`, `/admin(.html)`, and `/dashboard(.html)`.
9. `tests/php/run_tests.php` — Updated isolated SQLite DDL to mirror `database/schema.sql` and added Phase 1 regression tests (Suites 9–11).

---

## 2. Schema Mismatches Corrected
- **`user_sessions`:** `token_hash` → `token_jti`; `last_active_at` → `last_activity_at`
- **`pending_registrations`:** `registration_token` → `verification_token_hash`; `accepted_terms` → `terms_accepted`; `status` → `email_verified` / `consumed_at`; added required `NOT NULL` fields (`mobile_number`, `terms_version`, `privacy_version`, `terms_accepted_at`, `expires_at`)
- **`documents`:** `user_id` removed; `stored_path` → `stored_filename`; `file_size` → `size_bytes`
- **`seniors`:** `verification_status` → `is_verified` / `status`
- **`chat_conversations`:** `domain_hint` → `domain`
- **`ai_interactions`:** `interaction_id`, `user_id`, `topic`, `model_used` → `user_email`, `detected_domain`, `sources_json`
- **`opportunities`:** generated deterministic `id`, populated `original_registration_url`, replaced `status`/`verification_status` with `registration_status`
- **`opportunity_expiry_audit_logs`:** `opportunity_id`, `source_platform`, `expired_at` → `record_id`, `source_table`, `provider`, `grace_period_expired_at`, `deleted_at`, `reason`

---

## 3. Security & Scrypt Notes
- **Server-Side Dashboard HTML Guard:** Direct `.html` and clean-URL requests to student, mentor, and admin dashboards are intercepted by `.htaccess` → `page_guard.php` before any HTML is served.
- **Session Idle Timeout & Audit Logging:** `AuthMiddleware::resolveUser()` revokes idle sessions past `ADMIN_IDLE_MINUTES` / `SESSION_IDLE_MINUTES`; `Logger::audit()` records auth, mentor approval, and webhook events in `audit_logs`.
- **Legacy Node.js `scrypt` Compatibility:** Node.js `src/services/auth_service.js` hashes passwords using `crypto.scryptSync(password, salt, 64)` (RFC 7914 scrypt, `N=16384, r=8, p=1, dkLen=64`, stored as `salt:128hex`). Standard PHP 8.2 shared-hosting extensions (`ext-openssl`, `ext-sodium`) do **not** expose raw RFC 7914 `EVP_PBE_scrypt` (`sodium_crypto_pwhash_scryptsalsa208sha256` uses Salsa20/8). To avoid an unverified approximation or slow pure-PHP CPU DoS, `PasswordService.php` continues to detect `salt:128hex` safely without resetting user passwords; **Phase 2** will complete the `POST /api/auth/forgot-password` & `reset-password` OTP flow (or an authorized one-time migration) so legacy users can upgrade cleanly to `bcrypt`.

---

## 4. Test Execution & Environment Limitations
- **Updated Test Suite (`tests/php/run_tests.php`):** Expanded from 8 to **11 test suites** covering schema-aligned registration/OTP, session idle timeout & audit logging, dashboard HTML role protection, 48h UTC expiry + audit log schema, and Razorpay webhook persistence/idempotency.
- **Not Executed Locally (Environment Limitation):** `php` CLI (PHP 8.2 + `pdo_sqlite` / `pdo_mysql`) and a local MariaDB 11.4 server are **not installed** on this Windows workstation, so `tests/php/run_tests.php` and live MariaDB queries could **not** be executed here. SQLite tests do not substitute for live MariaDB 11.4 verification.

---

## 5. Remaining Known Risks (Deferred to Phase 2+)
1. `POST /api/auth/forgot-password` & `reset-password` are not yet implemented in PHP (needed for legacy `scrypt` users).
2. `login_logs` table persistence, Admin 2FA (`two_factor_challenges`), and `GET /api/documents/:id/download` remain for Phases 2 & 7.
3. The remaining `178` Node.js API endpoints (including `sync_announcements.php` real fetching) remain unported until Phases 2–8.

**Stopping after Phase 1 for your review and approval before proceeding to Phase 2.**
