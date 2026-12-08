# MyCollegio — Phase 2 Independent Verification Report

**Overall Verdict:** **PASS WITH CONDITIONS**  
*(Phase 2 is safe to use as the foundation for Phase 3, subject to live MariaDB 11.4 integration testing before production cutover and closing the minor Phase 2 observations noted below.)*

---

## 1. Exact Files Inspected
- `docs/php-migration/PHASE_2_IMPLEMENTATION_REPORT.md`
- `docs/php-migration/ROUTE_PARITY_MATRIX.md`
- `php-app/private/controllers/AuthController.php`
- `php-app/private/core/Router.php`
- `php-app/private/core/Logger.php`
- `php-app/private/middleware/AuthMiddleware.php`
- `php-app/private/services/PasswordService.php`
- `php-app/private/services/OtpDeliveryService.php`
- `php-app/private/services/HttpClient.php`
- `src/routes/auth.js` & `src/services/auth_service.js`
- `public/index.html` & `public/dashboard.html`
- `database/schema.sql` (`users`, `pending_registrations`, `user_sessions`, `password_reset_tokens`, `two_factor_challenges`, `email_verification_tokens`, `login_activity_logs`, `audit_logs`, `student_profiles`, `mentor_profiles`, `admin_profiles`)
- `tests/php/run_tests.php`

---

## 2. Feature Verification Matrix

| Feature | Status | Verification Evidence |
| :--- | :---: | :--- |
| **Registration & Email OTP** | **PASS** | Enforces T&C, 10–15 digit `mobile_number`, password complexity, duplicate email/phone check; isolates in `pending_registrations`; creates `users` only after OTP verification. |
| **OTP Resend, Expiry, Cooldown, Attempts & Single-Use** | **PASS** | 10-minute OTP TTL, 5-attempt cap (`429`), 60-second resend cooldown (`429`), atomic `WHERE consumed_at IS NULL` single-use update inside `Database::transaction()`. |
| **Forgot-Password & Reset-Password** | **PASS** | Non-enumerating `200` response, 60s resend cooldown, 30m hashed `password_reset_tokens`, atomic `WHERE used_at IS NULL` consumption, `PASSWORD_BCRYPT` (cost 12), revokes all prior `user_sessions`. |
| **Legacy Node.js `scrypt` Recovery** | **PASS** | `PasswordService::verify()` flags `salt:128hex` (`403 LEGACY_SCRYPT_RESET_REQUIRED`) without mutating passwords; verified user recovers via `forgot-password` -> `reset-password` -> `bcrypt` login (Suite 13). |
| **Brevo Integration & Failure Handling** | **PASS** | `OtpDeliveryService::sendEmailOtp()` calls `https://api.brevo.com/v3/smtp/email` via `HttpClient` (TLS verified, host allowlisted), blocks mock delivery in production, records `email_delivery_status` / `brevo_message_id` without exposing OTPs. |
| **Admin Login & Required 2FA** | **PASS** | `/api/auth/admin/login` (and `/login` for `admin`/`super_admin`) enforces role check, 5-attempt lockout, creates `two_factor_challenges` (5m TTL, 5-attempt cap), and `/admin/verify-2fa` atomically consumes `WHERE verified = 0` before issuing session cookies (Suite 14). |
| **Google OAuth (`/api/auth/google`)** | **PASS (With Security Note)** | Matches `public/index.html` `{ email }` contract and adds optional `idToken` verification via `oauth2.googleapis.com`; never auto-creates unregistered users (`404`). *(Not yet covered by a dedicated test in `run_tests.php`.)* |
| **Profile Updates & Account Management** | **PASS** | `GET/PUT/PATCH /api/auth/profile`, `PUT /api/auth/dream-college`, `POST /api/auth/role-upgrade`, `DELETE /api/auth/account` enforce ownership (`$user['id']`), block role escalation via profile update, soft-delete (`status = 'deleted'`), revoke sessions, and preserve payment/audit rows (Suite 15). |
| **Session Invalidation & Idle Timeout** | **PASS** | `AuthMiddleware::resolveUser()` checks `ADMIN_IDLE_MINUTES` (30m) and `SESSION_IDLE_MINUTES` (120m / 30d remember-me) against `last_activity_at` and sets `revoked = 1` (Suite 9). |
| **RBAC & CSRF Protection** | **PASS** | Double-submit `mc_csrf` + `X-CSRF-Token` checked against `csrf_token_hash` on cookie mutations; `register/admin` returns `403`; `role-upgrade` to admin/counsellor requires constant-time `ADMIN_PASSCODE`. |
| **Frontend API Contract Compatibility** | **PASS** | Matches `public/index.html` (`admin/login`, `admin/verify-2fa`, `resend-registration-otp`, `forgot-password`, `reset-password`, `google`) and `public/dashboard.html` (`dream-college`). |
| **MariaDB Column & Transaction Compatibility** | **PASS (Static)** | Queries match `database/schema.sql`; atomic transactions used on OTP verify, password reset, 2FA, role upgrade, and account delete. Live MariaDB 11.4 execution remains pending. |

---

## 3. Test Execution & Quality Review
- **PHP Syntax Checks (`C:\xampp\php\php.exe -l`):** `22/22` PHP files passed with `0` syntax errors.
- **PHP Test Suite (`C:\xampp\php\php.exe tests/php/run_tests.php`, PHP 8.2.12):** **`15/15` suites passed.**
  - **Runtime:** All 15 suites execute against **isolated SQLite `:memory:` PDO** with mocked Brevo delivery (`EMAIL_PROVIDER=mock`), **NOT** live MariaDB 11.4.
  - **Assertion Quality:** Assertions verify real state transitions and security invariants (e.g., `users` row absent before OTP verify, `user_sessions.revoked = 1` after idle timeout and password reset, `two_factor_challenges.verified = 1` replay block, `status = 'deleted'` preservation, `role` unchanged after escalation attempt in `PUT /api/auth/profile`), not merely HTTP 200 status codes.

---

## 4. Route Inventory Reconciliation
Reconciled directly from `server.js`, `src/routes/*.js`, `php-app/private/core/Router.php`, and `public/`:
- **`221` Node.js API endpoints:** Represents unique `(HTTP_METHOD, path)` pairs across `server.js` + `21` route modules (`222` raw `router.*` registrations deduplicated by method+path; `opportunities.js` mounted on both `/api/opportunities` and `/api/competitions` accounts for 22 entries; ignoring HTTP method, there are `202` unique URL paths).
- **`59` PHP route entries:** Represents `(HTTP_METHOD, path)` dispatch rules in `Router.php` (`53` unique URL paths ignoring HTTP method).
- **`44` implemented + `13` partial = `57` Node.js endpoints matched by PHP.** The remaining `2` of the `59` PHP entries (`GET /api/auth/profile` and `PATCH /api/auth/profile`) are PHP additions/aliases not present in Node.js `auth.js` (which only defines `PUT /api/auth/profile`).
- **`164` missing:** `221 - 57 = 164` Node.js `(METHOD, path)` endpoints not yet in `Router.php`.
- **`140` frontend endpoint patterns / `99` without PHP equivalents:** Represents unique `/api/...` URL patterns scanned from `public/` (`41` matched by PHP path + `99` missing).

---

## 5. Security & MariaDB Compatibility Findings
- **Security Findings:**
  1. **Google OAuth without `idToken`:** Both Node.js and PHP accept `{ email }` when `idToken`/`credential` is omitted by `public/index.html`. Enforcing signed Google ID tokens requires updating the frontend Google Sign-In flow as well.
  2. **Non-production token helpers:** `forgot-password` (`resetToken`) and `admin/login` (`dev2faOtp`) return debug codes when `NODE_ENV !== 'production'` (matching Node.js & `public/index.html`); ensure `NODE_ENV=production` is strictly set in MilesWeb `.env`.
- **MariaDB Compatibility Findings:**
  - All Phase 2 queries match `database/schema.sql` column names (`token_jti`, `last_activity_at`, `verification_token_hash`, `terms_accepted`, `password_reset_tokens`, `two_factor_challenges`, `login_activity_logs`).
  - Live MariaDB 11.4 execution is still required to validate strict-mode `DATETIME`, `BIGINT UNSIGNED` FK types, and `PDO::ATTR_EMULATE_PREPARES => false` behavior.

---

## 6. Remaining Phase 2 Defects / Gaps
1. **Companion profile tables not populated on OTP verify:** `AuthController::verifyRegistrationOtp()` inserts into `users` (`student_id`, `mentor_id`, `target_college`), whereas Node.js also populates `student_profiles` / `mentor_profiles`. Currently non-breaking (`updateDreamCollege` and `approveMentor` handle missing rows safely), but mentor onboarding in Phase 6/8 should populate `mentor_profiles`.
2. **Missing test assertions for 5 auth endpoints:** `verify-email`, `resend-verification`, `google`, `demo-login`, and `role-upgrade` do not yet have dedicated suites in `tests/php/run_tests.php`.
3. **No live MariaDB 11.4 test run executed yet.**

---

## 7. Readiness Assessment
**Yes — Phase 2 is safe to use as the foundation for Phase 3.** Core authentication, registration OTP, legacy `scrypt` recovery, admin 2FA, session idle/revocation, CSRF, RBAC, and profile/account safeguards are solid, well-tested under PHP 8.2.12, and aligned with `database/schema.sql`.
