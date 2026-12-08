# MyCollegio — Deployment Readiness Checklist

- [x] `221/221` Node.js API endpoints implemented in PHP 8.2 (`php-app/private/core/Router.php`).
- [x] `26/26` PHP files pass `php -l` syntax validation.
- [x] `17/17` PHP SQLite unit/regression suites pass (`tests/php/run_tests.php`).
- [x] `10/10` Live MariaDB (`10.4.32-MariaDB`) `pdo_mysql` integration suites pass (`tests/php/mariadb_integration_test.php`).
- [x] `database/schema.sql` (`84` tables, `28` FKs, `58` indexes) and `001_baseline_seed.sql` verified.
- [x] Server-side dashboard HTML guard (`page_guard.php` + `.htaccess`) implemented.
- [x] Secret scan clean (`0` secrets or unsafe files in repository).
- [ ] **Hosting Verification (Pending Approval):** Confirm MilesWeb PHP 8.2 CLI path, `mod_rewrite`, and `pdo_mysql`/`curl`/`openssl` extensions.
- [ ] **Live Smoke Test (Pending Approval):** Verify `/api/health`, `/admin.html` 302 redirect, login/OTP, predictor, and webhook on staging/production domain.
