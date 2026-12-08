# MyCollegio — Security Remediation Report

> **Scope:** Remediation of fail-closed environment & secret handling findings from the post-migration independent audit.

## 1. Findings Remediated
| Severity | Finding | File(s) Fixed | Remediation Applied |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | `AuthMiddleware::hashToken()` fell back to hard-coded `'mycollegio-dev-secret-do-not-use-in-prod'`. | `php-app/private/middleware/AuthMiddleware.php` | Removed hard-coded fallback; now throws `RuntimeException` if `APP_SECRET`/`SESSION_SECRET` is missing, `< 32` chars, or a known dev placeholder. |
| **CRITICAL** | `Env::validateProduction()` defaulted missing `APP_ENV`/`NODE_ENV` to `'development'` and skipped checks. | `php-app/private/config/env.php` | Fails closed (`RuntimeException`) if neither `APP_ENV` nor `NODE_ENV` is explicitly set; rejects missing/weak/placeholder secrets and `PAYMENT_WEBHOOK_SECRET` defaults in production. Added `Env::resetForTests()`. |
| **HIGH** | `page_guard.php`, `sync_opportunities.php`, and `sync_announcements.php` did not invoke `Env::validateProduction()`. | `php-app/public/page_guard.php`, `php-app/private/cron/sync_opportunities.php`, `php-app/private/cron/sync_announcements.php` | All public web entry points and CLI cron scripts now call `Env::validateProduction()` before processing requests or jobs, failing closed without printing secrets. |
| **HIGH** | `PlatformController::paymentWebhook()` fell back to `'dev-webhook-secret'`. | `php-app/private/controllers/PlatformController.php` | Removed fallback; returns `500` if `PAYMENT_WEBHOOK_SECRET` is missing or equals `'dev-webhook-secret'`. |
| **MEDIUM** | `AuthController::roleUpgrade()` fell back to `'admin123'` in non-production. | `php-app/private/controllers/AuthController.php` | Removed `'admin123'` fallback; requires explicit `ADMIN_PASSCODE`. Updated `isProd()` to fail closed if env is unset. |

## 2. Verification (Suite 18 in `tests/php/run_tests.php`)
All 7 required security configuration tests were added and passed under PHP 8.2.12:
1. Production with missing `APP_SECRET` -> throws `RuntimeException` (**PASS**)
2. Production with default `mycollegio-dev-secret-do-not-use-in-prod` -> throws `RuntimeException` (**PASS**)
3. Production with `< 32` char secret -> throws `RuntimeException` (**PASS**)
4. Production with valid secret & config -> passes (**PASS**)
5. Missing `APP_ENV`/`NODE_ENV` -> throws `RuntimeException` (**PASS**)
6. Cron (`sync_opportunities.php`) with invalid config -> exits non-zero, no secret leaked (**PASS**)
7. Public API (`api_router.php`) with invalid config -> returns `{"success":false,...}`, no secret leaked (**PASS**)
