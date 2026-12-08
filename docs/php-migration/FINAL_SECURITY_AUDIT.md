# MyCollegio — Final Security Audit (PHP 8.2 + MariaDB)

**Verdict:** **PASS WITH CONDITIONS (No Critical/High Code Vulnerabilities Remaining; Hosting Verification Pending)**

## 1. Fixed & Verified Security Controls
- **Email + Password Only Authentication (Google OAuth Removed):** `GoogleTokenVerifier.php`, `/api/auth/google`, `/api/auth/google/config`, and frontend Google Sign-In UI were completely removed (legacy `google_id` DB column retained unused). Verified in `Suite 19` that removed Google routes return `404` and login strictly requires a valid registered email and password.
- **Coupon Reservation, Concurrency & Paid-Unfulfilled Reconciliation:** Dedicated `coupon_reservations` + `payment_reconciliations` lifecycle (`COUPON_PAYMENT_STATE_MACHINE.md`). Global `usage_limit` and `per_user_limit` are reserved atomically under `coupons ... FOR UPDATE` **before** any external Razorpay HTTP request (no DB transaction held open across HTTP). Expired reservations are safely released; already-`redeemed` reservations are never released by expiry; late payments after expiry with exhausted capacity are durably recorded in `payment_reconciliations` (`pending_refund`, `UNIQUE(order_id, gateway_payment_id)`). Verified with `6/6` genuine multi-process concurrency suites on `10.4.32-MariaDB` and SQLite Suites `20` & `21`.
- **Fail-Closed Secrets & Config:** Zero hardcoded dev secret fallbacks; enforced on `api_router.php`, `page_guard.php`, `sync_opportunities.php`, `sync_announcements.php` (`Suite 18`).
- **Auth, Sessions, CSRF, Files & Webhooks:** `bcrypt` cost 12, idle-timeout revocation, Admin 2FA, double-submit CSRF, server-side dashboard HTML guard, `realpath()` file containment, and constant-time HMAC-SHA256 webhooks.
- **Repo Secret Scan:** `0` secrets, `0` `admin123`/dev fallbacks, `0` unsafe files committed.

## 2. Open Risks / Conditions
- **Medium:** `163/220` active implemented routes are not yet individually exercised by automated endpoint tests (`57/220` directly tested; `POST /api/auth/google` intentionally removed).
- **Low / External:** MilesWeb `11.4.14-MariaDB`, Apache `mod_rewrite`, PHP 8.2 CLI path, and live external credentials (Brevo, Razorpay, Zoom, Gemini, Brabble, API.sh) require verification during approved staging/deployment.
