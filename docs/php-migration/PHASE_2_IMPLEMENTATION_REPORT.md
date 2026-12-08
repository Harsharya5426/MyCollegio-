# MyCollegio — Phase 2 Implementation Report (Authentication, Password Recovery, Profiles & RBAC)

> **Safety Confirmation:** All changes were made locally in `php-app/`, `tests/php/`, and `docs/php-migration/`. No MilesWeb connection, live hosting config, `.htaccess` production site, `.env` / `php-app/private/.env`, Node.js reference files (`server.js`, `src/`), or `database/schema.sql` was modified, and nothing was committed or pushed.

---

## 1. Endpoints Implemented (`24` PHP Auth Routes — Full `22/22` Node.js Parity + Profile Aliases)
- `GET /api/auth/csrf`
- `POST /api/auth/register`
- `POST /api/auth/register/student`
- `POST /api/auth/register/mentor`
- `POST /api/auth/register/admin` (403 disabled)
- `POST /api/auth/verify-registration-otp`
- `POST /api/auth/resend-registration-otp`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-verification`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`
- `POST /api/auth/login`
- `POST /api/auth/admin/login`
- `POST /api/auth/admin/verify-2fa`
- `POST /api/auth/google` (supports `idToken` verification via `oauth2.googleapis.com` + `email`/`googleId` parity)
- `POST /api/auth/demo-login` (blocked with 403 in production)
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/profile`
- `PUT /api/auth/profile` & `PATCH /api/auth/profile`
- `PUT /api/auth/dream-college`
- `POST /api/auth/role-upgrade`
- `DELETE /api/auth/account`

---

## 2. Files Changed
Backups saved outside the repository before editing:
- `php-app/private/controllers/AuthController.php`
- `php-app/private/core/Router.php`
- `php-app/private/core/Logger.php` (added `loginActivity()` for `login_activity_logs`)
- `tests/php/run_tests.php` (expanded DDL + Suites 12–15)
- `docs/php-migration/ROUTE_PARITY_MATRIX.md`, `FEATURE_GAP_REGISTER.md`, `SECURITY_AUDIT.md`, `TEST_STRATEGY.md`

---

## 3. Legacy `scrypt` Account Recovery & OTP/2FA Security Controls
- **Legacy `scrypt` Recovery:** `PasswordService::verify()` detects `salt:128hex` (`LEGACY_SCRYPT_RESET_REQUIRED`) without altering passwords. Users recover via `POST /api/auth/forgot-password` (non-enumerating 200 response, 60s cooldown, Brevo email OTP, HMAC-SHA256 hashed single-use `password_reset_tokens` with 30m TTL) and `POST /api/auth/reset-password` (atomic `WHERE used_at IS NULL` consumption, password complexity check, `PASSWORD_BCRYPT` cost 12 hash, failed-attempt/lockout clear, and full revocation of all prior `user_sessions`).
- **Admin Login & 2FA:** `admin/login` (and `login` for `admin`/`super_admin`) enforces role check, failed-attempt account lockout (5 failures → 15m lock), creates `two_factor_challenges` (`5m` TTL, 5-attempt cap), sends Brevo OTP, and `admin/verify-2fa` atomically consumes `WHERE verified = 0` before issuing session/CSRF cookies.
- **RBAC & Profile Safeguards:** `PUT/PATCH /api/auth/profile` ignores `role`/`status` escalation attempts; `POST /api/auth/role-upgrade` gates `admin`/`counsellor` behind constant-time `ADMIN_PASSCODE` verification and rotates sessions; `DELETE /api/auth/account` soft-deletes (`status = 'deleted'`) and revokes sessions while preserving payment/audit records.

---

## 4. Tests Executed & Exact Results
- **PHP Syntax Checks (`C:\xampp\php\php.exe -l`):** `AuthController.php`, `Router.php`, `Logger.php`, `tests/php/run_tests.php` — **0 syntax errors**.
- **PHP Automated Test Suite (`C:\xampp\php\php.exe tests/php/run_tests.php`, PHP 8.2.12):**
  - **Result:** `Completed: 15/15 PHP 8.2 migration test suites passed.` (isolated SQLite `:memory:` PDO with mocked Brevo delivery).
- **Tests Not Executed:**
  - Live MariaDB 11.4 execution (no local MariaDB server running; MilesWeb connection prohibited).
  - Live Google OAuth `idToken` HTTP round-trip to `oauth2.googleapis.com` (networked OAuth test deferred to staging/mocked HTTP harness).

---

## 5. Remaining Gaps & Next Phase
- Phases 3–8 (`payments`, `counselling_services`, `predictor` remaining routes, `admissions`, `announcements` real sync, `opportunities`, `seniors`/`zoom`, `documents` download, `senior_videos`, `admin` CRUD, `data_integration`) remain pending.
- **Stopping after Phase 2 for your review and approval before starting Phase 3.**
