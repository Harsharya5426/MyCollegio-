# MyCollegio — Security Remediation Report

> **Scope:** Complete remediation of all Critical/High security blockers on branch `migration-php`.

## 1. Remediated Findings (Fixed & Verified)
| Severity | Finding | File(s) Fixed | Verification |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | Unverified local-only refunds, order-substitution in `verifyServicePurchase()`, and client-supplied pricing fallback in `createOrder()`. | `PaymentsController.php`, `PlatformController.php`, `HttpClient.php`, `database/schema.sql` | **Suite 22 (`run_tests.php`):** Enforces Razorpay Refund API/manual verification, partial vs full refund coupon policy, strict `order_id`/captured/`amount`/`currency` binding in `verifyServicePurchase()`, and authoritative server pricing. |
| **CRITICAL** | Non-atomic coupon redemption race condition & paid-but-unfulfilled order gap (no upfront reservation, no per-user concurrency lock, no late-payment reconciliation). | `database/schema.sql`, `PaymentsController.php`, `PlatformController.php`, `Router.php` | **Suites 20 & 21 (`run_tests.php`) + `mariadb_concurrency_test.php` (`6/6`):** Upfront `coupon_reservations` under `coupons FOR UPDATE` before Razorpay HTTP; global & per-user limit enforcement under 4–5 concurrent PHP processes on `10.4.32-MariaDB`; TTL expiry, failure/cancel release, late-payment `payment_reconciliations`, and duplicate refund prevention. |
| **CRITICAL** | Hard-coded dev secret fallback in `AuthMiddleware::hashToken()` & fail-open `Env::validateProduction()`. | `AuthMiddleware.php`, `env.php` | **Suite 18 (`run_tests.php`):** Fails closed when `APP_ENV`/`NODE_ENV` is missing or `APP_SECRET`/`SESSION_SECRET` is weak/default. |
| **HIGH** | Missing `Env::validateProduction()` in `page_guard.php`, `sync_opportunities.php`, `sync_announcements.php`; `'dev-webhook-secret'` & `'admin123'` fallbacks. | `page_guard.php`, `sync_opportunities.php`, `sync_announcements.php`, `PlatformController.php`, `AuthController.php` | **Suite 18 (`run_tests.php`):** Subprocess tests confirm `api_router.php` and cron scripts fail closed without leaking secrets. |
