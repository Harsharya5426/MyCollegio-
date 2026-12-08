# MyCollegio — Final Deployment Readiness Audit & Temporary-URL Plan

- **Repository:** `Harsharya5426/MyCollegio-`
- **Branch:** `migration-php` (`main` untouched at `ed77dfad1dcccc21796e92f2d5865f986bcbed57`)
- **Audited Starting Commit:** `8207826922ff619ece945800e1339909b204d9c3` (following Google-auth removal `d593c231c5ad528e5ea22ac5d9f6933ca30a443f`)
- **Runtime Target:** PHP 8.2 + MariaDB 11.4.14 (Apache `mod_rewrite`, zero Composer/Node.js dependencies)

---

## 1. Architecture & Endpoint Parity Reconciliation

- **Original Node.js Backend (`server.js` + `src/routes/*.js`):** `220` unique `(METHOD, route)` pairs.
- **Current PHP Backend (`php-app/private/core/Router.php`):** `226` unique `(METHOD, route)` pairs (`0` duplicate dispatches).
  - **`219/220`** Node.js routes implemented in PHP.
  - **`1/220`** intentionally retired per owner decision: `POST /api/auth/google` (returns `404`; `users.google_id` retained as unused legacy column).
  - **`7`** PHP additions/aliases: `GET /api/announcements/refresh`, `GET /api/auth/profile`, `PATCH /api/auth/profile`, `POST /api/predictor/advanced`, `POST /api/predictor/predict`, `POST /api/payments/cancel`, `GET /api/payments/reconciliations`.
- **Direct Automated Test Coverage (`API_FUNCTIONAL_TEST_REPORT.md` & `ENDPOINT_TEST_COVERAGE.md`):** **`226/226`** active PHP routes directly executed against live `10.4.32-MariaDB` (`226` PASS, `0` FAIL, `0` UNTESTED, `13/13` security/RBAC/CSRF/404/405 checks PASS), plus `22/22` SQLite suites, `10/10` MariaDB integration suites, and `6/6` multi-process MariaDB concurrency suites. `114/114` frontend API calls match active PHP routes (`0` broken).

---

## 2. Prioritised Findings & Remediations

| ID | Severity | Finding | Fix & Verification | Status |
| :--- | :---: | :--- | :--- | :--- |
| **F-01** | **CRITICAL** | `PaymentsController::refundPayment()` marked `payments` `refunded` and decremented `coupons.used_count` locally without calling/verifying Razorpay Refunds API, and treated partial refunds as full refunds. | Implemented two-phase refund flow (`refund_status = 'pending'` before external HTTP -> `POST /v1/payments/{id}/refund` or manual `GET /v1/payments/{id}/refunds/{verify_refund_id}`), `4xx`/`5xx` reconciliation handling, `refund.processed` webhook confirmation, and partial-refund policy (partial refunds never restore coupon capacity). Verified in `Suite 22`. | **FIXED & VERIFIED** |
| **F-02** | **CRITICAL** | `PlatformController::verifyServicePurchase()` trusted client-supplied `razorpay_order_id`, skipped `payments` lookup, and bypassed `captureOrderAtomic()` and gateway status/amount/currency checks. | Enforced `razorpay_order_id === purchase.order_id`, required local `payments` record, verified Razorpay payment `order_id`, `status === 'captured'`, `amount`, and `currency`, and routed capture through `PaymentsController::captureOrderAtomic()`. Verified in `Suite 22` (11 edge cases). | **FIXED & VERIFIED** |
| **F-03** | **HIGH** | `PaymentsController::createOrder()` fell back to client-supplied `amount` when `counselling_service` `item_ref_id` was missing/invalid or for arbitrary `item_type`s. | Added `resolveAuthoritativeAmount()` enforcing server-side pricing for `counselling_service`, `senior_session`, and `premium_videos`, rejecting unknown `item_type`s and malformed/negative/overflowed amounts. Verified in `Suite 22`. | **FIXED & VERIFIED** |
| **F-04** | **MEDIUM** | `PaymentsController::validateCoupon()` did not enforce `per_user_limit` for authenticated callers, causing validation/checkout mismatch. | Passed `$authContext` into `validateCoupon()` to check `per_user_limit` identically to `createOrder()`. Verified in `Suite 22`. | **FIXED & VERIFIED** |
| **F-05** | **MEDIUM** | `PaymentsController::verifyPayment()` relied on Razorpay HMAC signature without verifying gateway `status === 'captured'`, `amount`, and `currency` when `PAYMENT_PROVIDER !== 'mock'`. | Added shared `fetchAndVerifyGatewayPayment()` check in both `verifyPayment()` and `verifyServicePurchase()`. Verified in `Suite 22`. | **FIXED & VERIFIED** |
| **F-06** | **LOW** | `Env` lacked `APP_BASE_URL` support and `schema.sql` header still listed `84 tables, 58 indexes`. | Added `APP_BASE_URL` to `Env::corsOrigins()` / `Env::baseUrl()` and updated `schema.sql` header (`86` tables, `28` FKs, `61` indexes). | **FIXED & VERIFIED** |

---

## 3. Deployment Readiness Matrix

| Domain | Item | Status | Evidence / Blocker |
| :--- | :--- | :---: | :--- |
| **App** | Complete 226-Endpoint API Parity & Functional Execution | **PASS** | `226/226` active routes + `13/13` security checks + `10/10` MariaDB write-effect DB checks passed on `10.4.32-MariaDB` (`API_FUNCTIONAL_TEST_REPORT.md`) |
| **App** | Live Chrome Browser UI Testing | **BLOCKED / UNVERIFIED** | `chrome_devtools` MCP timed out waiting for Chrome remote-debugging approval (`localhost:8000` PHP 8.2 server started cleanly) |
| **DB** | MariaDB `11.4.14` Live Compatibility | **UNVERIFIED** | Tested locally on `10.4.32-MariaDB` (`10/10` integration + `6/6` concurrency); `11.4.14-MariaDB` unavailable locally |
| **App** | Authentication (Email+Password, OTP, 2FA, RBAC, Google removed) | **PASS** | SQLite Suites `2-4, 9-10, 12-19`, MariaDB Suite `4-5` |
| **App** | Payments, Coupons, Refunds & Service Verification | **PASS** | SQLite Suites `7, 11, 20-22`, MariaDB Suite `7`, Concurrency `6/6` |
| **App** | Database Schema (`86` InnoDB tables, `28` FKs, `61` indexes) | **PASS** | Verified on `10.4.32-MariaDB` (`mariadb_integration_test.php`) |
| **App** | Secret Scan (`secret_scan.js`) | **PASS** | `0` secrets, `0` unsafe filenames |
| **Hosting** | MilesWeb PHP 8.2, extensions, `11.4.14-MariaDB`, `mod_rewrite`, CLI cron, HTTPS | **UNVERIFIED** | Requires verification in MilesWeb mPanel before cutover |
| **External** | Brevo, Razorpay test mode, Gemini, Zoom live credentials | **BLOCKED** | Must be provisioned by owner in `php-app/private/.env` |
| **Database** | Dedicated DB creation & import | **BLOCKED** | Requires explicit owner approval; 8 existing DBs untouched |

### Readiness Stages
1. **Code-Ready:** **PASS**
2. **Staging-Ready:** **BLOCKED** (pending owner DB provisioning & `private/.env`)
3. **Temporary-URL-Ready:** **BLOCKED** (pending MilesWeb mPanel temporary/preview/subdomain URL confirmation & Razorpay **test-mode** keys)
4. **Production-Ready:** **BLOCKED** (pending MilesWeb verification, live credentials, and expanded smoke testing of remaining `166` endpoints)
5. **Permanent-Domain-Ready:** **BLOCKED** (pending domain purchase, DNS, SSL, Brevo domain verification, and live Razorpay webhooks)

---

## 4. Temporary-URL Feasibility & Permanent-Domain Transition Plan

- **Domain-Independent Configuration:**
  - Frontend uses relative `/api/...` routes.
  - Session/CSRF cookies (`AuthMiddleware.php`) are host-only (no hardcoded `domain`), with `Secure` auto-enabled under HTTPS and `SameSite=Lax`.
  - `APP_BASE_URL` (with `APP_URL`, `FRONTEND_URL`, `BACKEND_URL`, `CORS_ALLOWED_ORIGINS`) controls CORS allowlisting and outbound links via `.env` only — **no code changes required** when switching from temporary URL to permanent domain.
- **Temporary-URL Access Options (Owner Must Verify in MilesWeb mPanel):**
  1. MilesWeb temporary/preview URL (if enabled on the shared hosting plan; note that some shared hosts restrict cookies/CORS or SSL on `~username` preview paths).
  2. A dedicated subdomain under an already-owned domain (e.g., `staging.<existing-domain>`) pointing to `/home/<cpanel_user>/mycollegio/public` (recommended if preview URLs lack AutoSSL, without modifying `public_html` or `justbin.info`).
- **Temporary-URL Payment Safety:** Keep `PAYMENT_PROVIDER=razorpay` with **Razorpay Test Keys (`rzp_test_*`) only** while on a temporary URL (`PAYMENT_PROVIDER=mock` is rejected in production). Never enable live Razorpay keys until the permanent domain, HTTPS, and webhook URLs are verified.
- **Permanent-Domain Transition Checklist (1 Month Later):**
  1. Purchase permanent domain and point DNS `A`/`CNAME` to MilesWeb IP.
  2. Enable AutoSSL / Let's Encrypt in mPanel and uncomment the HTTPS redirect in `php-app/public/.htaccess`.
  3. Update `APP_BASE_URL`, `APP_URL`, `FRONTEND_URL`, `BACKEND_URL`, `EMAIL_REDIRECT_URL`, and `CORS_ALLOWED_ORIGINS` in `private/.env` to `https://<permanent-domain>`.
  4. Verify Brevo sender/domain SPF+DKIM records if using the new domain's sender address.
  5. Switch Razorpay from `rzp_test_*` to live `rzp_live_*` keys and register `https://<permanent-domain>/api/payments/webhook` in Razorpay Dashboard.
  6. Run smoke tests (`/api/health`, `/admin.html` `302` guard, registration/OTP/login, predictor, and ₹1 test checkout/refund) and keep `ROLLBACK_AND_RECOVERY_PLAN.md` ready.

---

## 5. Cron Schedule Mapping & CLI Verification

| Script | Purpose | Intended Schedule | CLI Test Result |
| :--- | :--- | :---: | :--- |
| `php-app/private/cron/sync_opportunities.php` | Syncs competitions, hackathons, and opportunities (`OpportunitySyncService::syncAll`) + strict `> 48h` UTC expiry cleanup | `0 */6 * * *` (Every 6 hours) | **PASS** (`{"success":true,"result":{"triggeredBy":"cpanel_cron_6h","brabble":0,"apish":0,"errors":[],"expiredDeleted":0}}`) |
| `php-app/private/cron/sync_announcements.php` | Syncs official counselling notices (`AnnouncementsSyncService::syncAll`) with safe fallback on source failure | `0 */12 * * *` (Every 12 hours) | **PASS** (`{"success":true,"result":{"triggeredBy":"cpanel_cron_12h","sourcesChecked":6,"upserted":17,"cachedCount":17,"errors":["UPTAC: HTTP 0","JAC_DELHI: HTTP 0"]}}`) — fixed `official_announcements` column mismatch in `AnnouncementsSyncService.php` |

> **WordPress Cron Protection:** Both existing WordPress cron jobs (`justbin.info` at `6 * * * *` and `public_html` at `42 * * * *`) remain completely untouched.

---

## 6. External Integrations Status (Mocked vs Live)

| Integration | Local Verification | Live Hosting Status |
| :--- | :--- | :--- |
| **Brevo Email OTP** | **PASS (Mocked)** — `EMAIL_PROVIDER=mock` verified in Suites `2`, `3`, `12`, `13`, `14`, `17` | **UNVERIFIED** (requires live `BREVO_API_KEY` + verified sender) |
| **Razorpay Checkout, Webhooks & Refunds** | **PASS (Mocked / Test Fixtures)** — HMAC signatures, `HttpClient::$mockHandler` (`captured`, `authorized`, `4xx`, `504`, `pending`, `partial`, `verify_refund_id`, `refund.processed` webhook) verified in Suites `7`, `11`, `20`, `21`, `22` | **UNVERIFIED** (use `rzp_test_*` first on temporary URL) |
| **Google Gemini AI** | **PASS (Local DB Fallback)** — DB-grounded synthesizer verified in Suite `5` & `api_full_audit.php` | **UNVERIFIED** (requires live `GEMINI_API_KEY`) |
| **Zoom Server-to-Server OAuth** | **PASS (Config/Fallback)** — `GET /api/zoom/config` + booking lock verified in MariaDB Suite `8` | **UNVERIFIED** (requires live `ZOOM_*` credentials) |
| **Document Storage** | **PASS (Local Storage)** — `upload`, `download`, `delete` + `realpath()` containment verified in Suite `8` & `api_full_audit.php` | **UNVERIFIED** on MilesWeb `chmod 750` filesystem |

---

## 7. MilesWeb Hosting Readiness Checklist (All Hosting Items `UNVERIFIED`)

- [ ] Confirm PHP `8.2` selected and extensions enabled: `pdo_mysql`, `curl`, `openssl`, `mbstring`, `json`, `fileinfo`.
- [ ] Confirm `11.4.14-MariaDB` version and dedicated database creation + import (`database/schema.sql`, `001_baseline_seed.sql`) after owner approval.
- [ ] Confirm Apache `mod_rewrite` + `php-app/public/.htaccess` (`/api/*` -> `api_router.php`, dashboards -> `page_guard.php`, `<FilesMatch>` active).
- [ ] Confirm `private/` uploaded outside public document root with `logs/` & `storage/documents/` `chmod 750` and `private/.env` `chmod 600`.
- [ ] Confirm exact PHP 8.2 CLI binary path and configure `sync_opportunities.php` (`0 */6 * * *`) and `sync_announcements.php` (`0 */12 * * *`).
- [ ] Confirm temporary/preview or staging subdomain URL, AutoSSL HTTPS, and outbound HTTPS firewall access (`api.brevo.com`, `api.razorpay.com`, `zoom.us`, `api.zoom.us`, `generativelanguage.googleapis.com`).

