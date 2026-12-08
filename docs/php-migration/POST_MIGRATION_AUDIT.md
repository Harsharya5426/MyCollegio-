# MyCollegio — Post-Migration Independent Audit

**Overall Assessment:** **PASS WITH CONDITIONS**  
*(Critical secret/env fail-closed defects were identified and remediated; `221/221` endpoints are implemented and syntax-checked; `58` endpoints are directly tested (`40` on live `10.4.32-MariaDB`), while `163` endpoints are implemented-only and MilesWeb `11.4.14-MariaDB` + Apache `mod_rewrite` remain unverified until approved deployment.)*

---

## 1. Security Review Findings (By Severity)
- **CRITICAL (Remediated):** Hard-coded dev secret fallback in `AuthMiddleware::hashToken()` and fail-open default in `Env::validateProduction()` when `APP_ENV`/`NODE_ENV` is missing. Fixed and verified in Suite 18.
- **HIGH (Remediated):** Missing `Env::validateProduction()` in `page_guard.php`, `sync_opportunities.php`, `sync_announcements.php`; `'dev-webhook-secret'` fallback in `PlatformController::paymentWebhook()`. Fixed and verified.
- **MEDIUM (Open — Inherited / Planned):**
  1. `163/221` implemented endpoints have not been directly exercised by automated tests yet (see [ENDPOINT_TEST_COVERAGE.md](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/docs/php-migration/ENDPOINT_TEST_COVERAGE.md)).
  2. `POST /api/auth/google` accepts `{ email }` without `idToken` to match `public/index.html` (should be upgraded with frontend Google Identity Services JWT).
  3. Coupon `usage_limit` / `per_user_limit` race-condition check in `PaymentsController::createOrder()`/`verifyPayment()` is not atomically guarded with `WHERE used_count < usage_limit`.
- **LOW (Open):**
  1. `sync_announcements.php` HTML regex extractor depends on live portal HTML structures and has not been run against live external portals.
- **INFORMATIONAL:**
  1. SQL injection protection (PDO prepared statements, `ATTR_EMULATE_PREPARES => false`), CSRF double-submit, CORS allowlist, `bcrypt` cost 12, `basename()`/`realpath()` upload/download guards, and `X-Cron-Secret` constant-time checks are properly implemented.

---

## 2. MariaDB & Shared-Hosting Compatibility
- **Verified Locally:** `database/schema.sql` (`84` tables, `28` FKs, `58` indexes) + `001_baseline_seed.sql` imported cleanly into `10.4.32-MariaDB` (`127.0.0.1:3307`), and `10/10` `pdo_mysql` integration suites passed.
- **Unverified Hosting Requirements (MilesWeb):**
  1. Live `11.4.14-MariaDB` compatibility (tested locally on `10.4.32-MariaDB`).
  2. Live Apache `mod_rewrite` for `php-app/public/.htaccess` (`api_router.php` & `page_guard.php`).
  3. MilesWeb PHP 8.2 CLI binary path and enabled extensions (`pdo_mysql`, `curl`, `openssl`, `mbstring`, `fileinfo`).
  4. Outbound HTTPS firewall allowlist for Brevo, Razorpay, Zoom, Gemini, Brabble, API.sh, and official portals.

---

## 3. Documentation Reconciliation
- Updated `SECURITY_FINDINGS.md` to remove the stale `164 endpoints unported` statement and align with `FINAL_ROUTE_PARITY_REPORT.md` (`221/221` route-mapped).
- Clearly distinguished Implemented (`221`), Syntax-Checked (`26/26` files), Directly Tested (`58`), Live MariaDB Tested (`40`), and Hosting-Verified (`0`) in `ENDPOINT_TEST_COVERAGE.md`.
