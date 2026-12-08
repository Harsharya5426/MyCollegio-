# MyCollegio — Deployment Runbook Draft (Requires Explicit Approval)

> **DO NOT EXECUTE WITHOUT EXPLICIT OWNER APPROVAL.**
> Protect all 8 pre-existing MilesWeb databases, `justbineco.com` (`public_html`), `justbin.info`, and both WordPress cron jobs.
> **Note:** No MyCollegio production database is assumed to exist or be imported yet; dedicated database creation and import occur **only** after explicit owner approval.

## Phase A — Hosting & Application Preparation (Unexecuted)

1. **Create Dedicated Website & Document Root:** In MilesWeb mPanel, add the dedicated MyCollegio domain with Document Root `/home/<cpanel_user>/mycollegio/public` (separate from `public_html` and `justbin.info`).
2. **Verify PHP 8.2 & Extensions:** Select PHP 8.2 and confirm `pdo_mysql`, `curl`, `openssl`, `mbstring`, `json`, `fileinfo`.
3. **Authentication Mode:** MyCollegio uses **email + password authentication only** (registration -> Brevo email OTP -> password -> login, plus Admin 2FA). Do **not** provision Google OAuth credentials (`GOOGLE_CLIENT_ID` is removed).
4. **Upload Private Backend:** Upload `php-app/private/` to `/home/<cpanel_user>/mycollegio/private/` (outside web root). Ensure `logs/` and `storage/documents/` are `chmod 750`.
5. **Create `private/.env`:** Populate all variables from `PRODUCTION_ENVIRONMENT_VARIABLES.md` (`chmod 600`).
6. **Upload Public Frontend & Entry Points:** Copy `public/*` plus `php-app/public/.htaccess`, `api_router.php`, and `page_guard.php` into `/home/<cpanel_user>/mycollegio/public/`.
7. **Enable SSL:** Enable AutoSSL/Let's Encrypt in mPanel and uncomment the HTTPS redirect in `.htaccess`.

## Phase B — Dedicated Database Provisioning & Import (Strictly Separate Steps, Requires Approval)

1. **Planned Database Creation:** Create a **new, dedicated** MariaDB database (e.g., `<cpanel_user>_mycollegio_db`) and dedicated least-privilege database user in MilesWeb mPanel. Do **not** touch any of the 8 existing databases.
2. **Schema Import:** Import `database/schema.sql` (`86` InnoDB tables, `28` foreign keys, `utf8mb4_unicode_ci`; `users.google_id` retained as an unused legacy column for compatibility) into the new dedicated database.
3. **Baseline Seed Import:** Import `database/seed/001_baseline_seed.sql` (counselling authorities, baseline CMS/service records).
4. **Data Migration (If Migrating Legacy Records):** Migrate existing user/application records from the legacy Node.js store only via an explicitly approved migration script (`scrypt` password hashes remain supported via the self-service recovery flow; no automatic Google account linking).
5. **Validation:**
   - Run `php scripts/test-mariadb-connection.php` (read-only connection & table count check).
   - Verify `GET /api/health`, unauthenticated `GET /admin.html` -> `302` redirect, registration/OTP/email+password login, predictor, coupon reservation/verify, and Razorpay webhook.
   - Configure MyCollegio cron jobs only (preserve both WordPress crons):
     - `0 */6 * * * <php82_cli> /home/<cpanel_user>/mycollegio/private/cron/sync_opportunities.php`
     - `0 */12 * * * <php82_cli> /home/<cpanel_user>/mycollegio/private/cron/sync_announcements.php`
6. **Rollback:** Follow `ROLLBACK_AND_RECOVERY_PLAN.md` immediately if validation fails.
