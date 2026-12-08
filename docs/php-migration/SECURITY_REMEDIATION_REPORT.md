# MyCollegio — Security Remediation Report

> **Scope:** Complete remediation of all Critical/High security blockers on branch `migration-php`.

## 1. Remediated Findings (Fixed & Verified)
| Severity | Finding | File(s) Fixed | Verification |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | Unverified email-only Google login bypass (`window.prompt` + `POST /api/auth/google` without token). | `php-app/private/services/GoogleTokenVerifier.php`, `AuthController.php`, `Router.php`, `public/index.html` | **Suite 19 (`run_tests.php`):** Rejects missing, empty, malformed, `alg=none`, invalid sig, wrong `aud`/`iss`, expired, unverified email, and admin impersonation; authenticates only via cryptographically verified RS256 JWKS payload. |
| **CRITICAL** | Non-atomic coupon redemption race condition (`usage_limit` could be exceeded under concurrency or retries). | `PaymentsController.php`, `PlatformController.php` | **Suite 20 (`run_tests.php`) + `mariadb_concurrency_test.php` (`2/2`):** `SELECT ... FOR UPDATE` + atomic `UPDATE coupons SET used_count = used_count + 1 WHERE ... used_count < usage_limit` inside `Database::transaction()`. Verified with 2 and 5 genuinely simultaneous PHP CLI processes on `10.4.32-MariaDB`. |
| **CRITICAL** | Hard-coded dev secret fallback in `AuthMiddleware::hashToken()` & fail-open `Env::validateProduction()`. | `AuthMiddleware.php`, `env.php` | **Suite 18 (`run_tests.php`):** Fails closed when `APP_ENV`/`NODE_ENV` is missing or `APP_SECRET`/`SESSION_SECRET` is weak/default. |
| **HIGH** | Missing `Env::validateProduction()` in `page_guard.php`, `sync_opportunities.php`, `sync_announcements.php`; `'dev-webhook-secret'` & `'admin123'` fallbacks. | `page_guard.php`, `sync_opportunities.php`, `sync_announcements.php`, `PlatformController.php`, `AuthController.php` | **Suite 18 (`run_tests.php`):** Subprocess tests confirm `api_router.php` and cron scripts fail closed without leaking secrets. |
