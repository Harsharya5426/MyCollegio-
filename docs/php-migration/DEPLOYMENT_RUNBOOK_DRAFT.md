# MyCollegio — Deployment Runbook Draft (Requires Explicit Approval)

> **DO NOT EXECUTE WITHOUT EXPLICIT OWNER APPROVAL.** Keep `justbineco.com` (`public_html`), `justbin.info`, all 8 pre-existing DBs, and both WordPress cron jobs untouched.

1. **Create Dedicated Website & Document Root:** In MilesWeb mPanel, add the dedicated MyCollegio domain with Document Root `/home/<cpanel_user>/mycollegio/public` (separate from `public_html` and `justbin.info`).
2. **Verify PHP 8.2 & Extensions:** Select PHP 8.2 and confirm `pdo_mysql`, `curl`, `openssl`, `mbstring`, `json`, `fileinfo`.
3. **Verify/Seed Dedicated MariaDB Database:** Confirm `justbine1_mycollegio_db` has 84 tables + baseline seed (already imported; back up before cutover).
4. **Upload Private Backend:** Upload `php-app/private/` to `/home/<cpanel_user>/mycollegio/private/` (outside web root). Ensure `logs/` and `storage/documents/` are `chmod 750`.
5. **Create `private/.env`:** Populate all variables from `PRODUCTION_ENVIRONMENT_VARIABLES.md` (`chmod 600`).
6. **Upload Public Frontend & Entry Points:** Copy `public/*` plus `php-app/public/.htaccess`, `api_router.php`, and `page_guard.php` into `/home/<cpanel_user>/mycollegio/public/`.
7. **Enable SSL:** Enable AutoSSL/Let's Encrypt in mPanel and uncomment the HTTPS redirect in `.htaccess`.
8. **Configure MyCollegio Cron Jobs (Do NOT touch WordPress crons):**
   - `0 */6 * * * <php82_cli> /home/<cpanel_user>/mycollegio/private/cron/sync_opportunities.php`
   - `0 */12 * * * <php82_cli> /home/<cpanel_user>/mycollegio/private/cron/sync_announcements.php`
9. **Smoke Tests:** Verify `GET /api/health`, unauthenticated `GET /admin.html` -> `302` redirect, login/OTP, predictor, and Razorpay webhook.
