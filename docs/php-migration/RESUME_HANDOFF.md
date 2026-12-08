# MyCollegio — PHP 8.2 + MariaDB Migration Resume Handoff

- **Repository:** `Harsharya5426/MyCollegio-`
- **Branch:** `migration-php`
- **Status:** Security remediation, Google OAuth removal (email+password-only auth; `google_id` column retained as legacy/unused), coupon reservation/reconciliation lifecycle, & deployment readiness audit complete (`21/21` SQLite suites, `10/10` MariaDB integration suites, `6/6` genuine multi-process concurrency suites on `10.4.32-MariaDB`, `29/29` `php -l` clean, `0` secrets).
- **Remaining:** Owner provisioning of `private/.env` secrets, MilesWeb hosting verification (`11.4.14-MariaDB`, `mod_rewrite`, PHP 8.2 CLI path), and explicit approval before deployment.
