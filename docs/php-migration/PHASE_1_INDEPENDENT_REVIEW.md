# MyCollegio — Phase 1 Independent Code Review & Verification

**Verdict:** **PASS WITH CONDITIONS**  
*(All Phase 1 code changes, schema alignments, security fixes, and PHP 8.2.12 unit/regression tests pass; live MariaDB 11.4 integration execution and Apache `.htaccess` rewrite verification remain pending as conditions before production cutover.)*

---

## 1. Actual Files & Functions Reviewed
- `php-app/private/core/Logger.php` (`audit()`)
- `php-app/private/middleware/AuthMiddleware.php` (`resolveUser()`, `enforceCsrf()`, `getDashboardPathForRole()`, `checkDashboardAccess()`)
- `php-app/private/controllers/AuthController.php` (`register()`, `verifyRegistrationOtp()`, `login()`, `createSessionResponse()`, `logout()`)
- `php-app/private/controllers/AiController.php` (`createConversation()`, `chat()`)
- `php-app/private/controllers/SecondaryController.php` (`listDocuments()`, `uploadDocument()`, `deleteDocument()`, `approveMentor()`)
- `php-app/private/controllers/PlatformController.php` (`publicStats()`, `paymentWebhook()`)
- `php-app/private/services/OpportunitySyncService.php` (`deleteExpiredStrict48h()`, `upsertItems()`)
- `php-app/private/services/PasswordService.php` (`verify()`, `isLegacyScrypt()`)
- `php-app/private/config/env.php` (`validateProduction()`)
- `php-app/public/page_guard.php` & `php-app/public/.htaccess`
- `tests/php/run_tests.php` (Suites 1–11)
- Reference baselines: `database/schema.sql`, `src/services/auth_service.js`, `src/middleware/auth.js`, `src/routes/payments.js`, `public/*.html`

---

## 2. Confirmed Correct Changes
1. **Schema Alignment:**
   - `user_sessions`: `token_jti`, `last_activity_at`, `remember_me` match `database/schema.sql` (`L93-106`).
   - `pending_registrations`: `mobile_number`, `terms_accepted`, `terms_version`, `privacy_version`, `terms_accepted_at`, `verification_token_hash`, `email_verified`, `email_delivery_status`, `expires_at`, `consumed_at` match `database/schema.sql` (`L216-243`).
   - `documents`: `student_email`, `stored_filename`, `size_bytes` match `database/schema.sql` (`L849-860`).
   - `seniors`: `is_verified`, `status` match `database/schema.sql` (`L414-437`).
   - `chat_conversations.domain` & `ai_interactions` (`user_email`, `detected_domain`, `prompt`, `response`, `sources_json`) match `database/schema.sql` (`L939-961`).
   - `opportunity_expiry_audit_logs` (`record_id`, `source_table`, `title`, `provider`, `registration_deadline`, `grace_period_expired_at`, `deleted_at`, `reason`) matches `database/schema.sql` (`L1428-1439`).
2. **Session Idle Timeout & Audit Logging:** `AuthMiddleware::resolveUser()` enforces `ADMIN_IDLE_MINUTES` (30m) and `SESSION_IDLE_MINUTES` (120m / 43200m remember-me) against `last_activity_at`, revokes idle sessions (`revoked = 1`), and `Logger::audit()` writes redacted records to `audit_logs`.
3. **Dashboard HTML Guard:** `php-app/public/.htaccess` + `php-app/public/page_guard.php` + `AuthMiddleware::checkDashboardAccess()` cover all protected dashboard pages (`admin.html`, `dashboard.html`, `mentor-dashboard.html`) and clean URLs (`/student-dashboard`, `/mentor-dashboard`, `/admin-dashboard`, `/admin`, `/dashboard`) without redirect loops, while leaving public pages (`index.html`, `predictor.html`, `counselling.html`, `hackathons.html`, `mentor-pending.html`, `mycollegio-ai.html`, `senior-connect.html`, `senior-videos.html`, `home.html`) and static assets accessible.
4. **Legacy `scrypt` Analysis:** Node.js `src/services/auth_service.js` uses `crypto.scryptSync(password, salt, 64)` (RFC 7914 scrypt, `N=16384, r=8, p=1, dkLen=64`). Local PHP 8.2.12 (`curl`, `mbstring`, `openssl`, `PDO`, `pdo_mysql`, `pdo_sqlite`; `ext-sodium` not loaded) and standard shared-hosting PHP extensions do not expose raw RFC 7914 `EVP_PBE_scrypt` (`sodium_crypto_pwhash_scryptsalsa208sha256` uses Salsa20/8 and `$7$`/`s2$` format, which is incompatible). `PasswordService::verify()` correctly rejects legacy `salt:128hex` hashes with `LEGACY_SCRYPT_RESET_REQUIRED` without mutating passwords.

---

## 3. Defects Found During Review & Narrowly Scoped Fixes Applied
1. **MariaDB `DATETIME` Format Defect in `OpportunitySyncService::upsertItems()`:**
   - *Defect:* Raw provider deadline strings (e.g., ISO-8601 `2026-12-10T12:00:00Z`) were passed directly to `opportunities.registration_deadline` (`DATETIME`), which fails in MariaDB 11.4 strict mode (`#1292 Incorrect datetime value`).
   - *Fix:* Normalized valid parsed UTC deadlines to `gmdate('Y-m-d H:i:s', $ts)` before `INSERT`/`UPDATE`.
2. **Non-Atomic Expiry Audit + Delete in `OpportunitySyncService::deleteExpiredStrict48h()`:**
   - *Defect:* `INSERT INTO opportunity_expiry_audit_logs` and `DELETE FROM opportunities` ran outside a transaction.
   - *Fix:* Wrapped both statements in `Database::transaction(...)`.
3. **Duplicate Webhook Audit Log Spam in `PlatformController::paymentWebhook()`:**
   - *Defect:* Duplicate `payment.captured` replays skipped DB updates correctly, but still inserted duplicate `audit_logs` rows.
   - *Fix:* Returned `$stateChanged` from `Database::transaction(...)` so `Logger::audit()` only logs actual state transitions.
4. **Missing Exact 48-Hour Equality Boundary Test in `tests/php/run_tests.php`:**
   - *Fix:* Added `KeepExact48h` (`2026-12-04T12:00:00Z` evaluated at `2026-12-06T12:00:00Z`) to verify equality does not trigger deletion.

---

## 4. Security Concerns
- **Phase 2 Required for Legacy `scrypt` Users:** `POST /api/auth/forgot-password` and `POST /api/auth/reset-password` are not yet ported in PHP, so legacy `scrypt` users cannot complete self-service password upgrade until Phase 2.
- **Webhook Event Table:** Because `database/schema.sql` has no dedicated `webhook_events` table, idempotency relies on `payments.status` / `service_purchases.payment_status` state transitions. Out-of-order `payment.failed` cannot downgrade `captured` or `refunded` records. Note that `refund.*` webhook events are not handled yet (planned with `POST /api/payments/:id/refund` in Phase 3).
- **Direct `page_guard.php` Access:** Requesting `/page_guard.php` directly returns `404 Not found.` because `checkDashboardAccess()` only allows mapped dashboard paths.

---

## 5. SQL Compatibility Concerns
- **MariaDB 11.4 Runtime Not Executed:** While SQLite `:memory:` tests validate query structure and aligned column names, SQLite is permissive on `DATETIME` formatting, `UNSIGNED` integers, and `TEXT`/`VARCHAR` lengths. All Phase 1 queries must be verified against a local MariaDB 11.4 instance before deployment.

---

## 6. Tests Executed & Exact Results
- **PHP Syntax Check (`C:\xampp\php\php.exe -l`):**
  - `22/22` PHP files across `php-app/`, `scripts/test-mariadb-connection.php`, and `tests/php/run_tests.php`: **No syntax errors detected**.
- **PHP Automated Suite (`C:\xampp\php\php.exe tests/php/run_tests.php`, PHP 8.2.12):**
  - **Result:** `Completed: 11/11 PHP 8.2 migration test suites passed.` (against isolated SQLite `:memory:` PDO).

---

## 7. Tests Not Executed & Why
- **Live MariaDB 11.4 Integration Tests:** Not executed because no local MariaDB 11.4 server was started/configured in this review, and connecting to MilesWeb is prohibited.
- **Apache `.htaccess` Rewrite Integration Test:** `page_guard.php` rewrite rules in `php-app/public/.htaccess` were verified statically; live Apache `mod_rewrite` dispatch requires a local Apache + PHP 8.2 test or staging check.

---

## 8. Required Corrections (Condition Before Cutover)
1. Run `tests/php/run_tests.php` (or a MariaDB PDO harness) against an **isolated local MariaDB 11.4** instance loaded with `database/schema.sql` + `database/seed/001_baseline_seed.sql`.
2. Proceed with **Phase 2** (`forgot-password`, `reset-password`, `resend-registration-otp`, `admin/login`, `admin/verify-2fa`, `google` OAuth) so legacy `scrypt` accounts have a working self-service migration path.

---

## 9. Practical Local MariaDB Verification Procedure (Without MilesWeb)
1. Install or start a local MariaDB 11.4 server (port `3306`, `utf8mb4`).
2. Create an isolated local database `mycollegio_local_test` and import `database/schema.sql` then `database/seed/001_baseline_seed.sql`.
3. Export local-only test env vars (`DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=mycollegio_local_test`, `DB_USER=root`, `DB_PASS=<local>`), keeping `php-app/private/.env` untouched.
4. Run `C:\xampp\php\php.exe scripts/test-mariadb-connection.php` to verify `pdo_mysql` connectivity and `84` tables.
5. Verify Apache `mod_rewrite` locally via XAMPP Apache pointing a test VirtualHost at `php-app/public/` (with `public/*.html` copied in) to confirm `/admin.html`, `/dashboard.html`, `/mentor-dashboard.html` redirect unauthenticated requests to `/index.html?authRequired=1`.
