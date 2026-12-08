# MyCollegio — MilesWeb Premium Shared Hosting Deployment Readiness

> **NO DEPLOYMENT EXECUTED.** Distinguishes confirmed local facts from hosting items requiring MilesWeb verification.

## 1. Confirmed Locally
- **Zero Node.js Runtime Required in Production:** All `220` active API endpoints run on PHP 8.2 (`php-app/`) with zero Composer dependencies (`POST /api/auth/google` intentionally decommissioned for email+password-only auth).
- **MariaDB Schema & Seed:** `database/schema.sql` (`84` tables, `28` FKs, `58` indexes, `InnoDB`, `utf8mb4_unicode_ci`) + `database/seed/001_baseline_seed.sql` verified on `10.4.32-MariaDB`.
- **Private File & WordPress Isolation:** Secrets (`.env`), logs, and uploaded documents live in `private/` outside the public document root; `justbineco.com` (`public_html`), `justbin.info`, the 8 existing DBs, and the 2 WordPress cron jobs remain untouched.
- **CLI Cron Scripts:** `sync_opportunities.php` (`0 */6 * * *`) and `sync_announcements.php` (`0 */12 * * *`) enforce `PHP_SAPI === 'cli'`, `Env::validateProduction()`, and MariaDB `GET_LOCK` advisory locks.

## 2. Unverified Items Requiring MilesWeb Verification
1. **Live MariaDB Version:** Hosting target is `11.4.14-MariaDB` (local tests ran on `10.4.32-MariaDB`).
2. **PHP 8.2 Extensions:** Confirm `pdo_mysql`, `curl`, `openssl`, `mbstring`, `json`, `fileinfo` are enabled in MilesWeb mPanel.
3. **Apache `mod_rewrite` & `.htaccess`:** Confirm `php-app/public/.htaccess` routes `/api/*` to `api_router.php` and protected dashboards to `page_guard.php`, and `<FilesMatch>` denies hidden/config files.
4. **PHP 8.2 CLI Binary Path & Limits:** Confirm exact CLI path for cPanel/mPanel cron jobs, `upload_max_filesize` (>= 10M), and `max_execution_time` (>= 60s for sync crons).
5. **Outbound HTTPS Connectivity:** Confirm MilesWeb firewall allows outbound HTTPS to `api.brevo.com`, `api.razorpay.com`, `zoom.us`, `api.zoom.us`, `generativelanguage.googleapis.com`, `brabble.ai`, and `api.api.sh`.
