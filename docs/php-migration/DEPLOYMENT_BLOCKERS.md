# MyCollegio — Prioritised Deployment Blockers

| Severity | Finding | Evidence | Required Action | Owner | Blocks Launch? |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **High** | **Live MilesWeb PHP 8.2 / Apache / `11.4.14-MariaDB` verification pending** | Local tests ran on PHP 8.2.12 + `10.4.32-MariaDB`; MilesWeb Apache `mod_rewrite` & PHP CLI path unverified | Confirm PHP 8.2 extensions (`pdo_mysql`, `curl`, `openssl`, `mbstring`, `fileinfo`), `mod_rewrite`, and CLI path in mPanel, then run smoke tests on staging/new root | Hosting Provider / Owner | **Yes** |
| **High** | **Production secrets & external credentials not yet provisioned on server** | `php-app/private/.env` is not deployed; `GOOGLE_CLIENT_ID`, `BREVO_API_KEY`, `PAYMENT_KEY_*`, `PAYMENT_WEBHOOK_SECRET`, `APP_SECRET` required | Create `private/.env` outside `public/` with live/sandbox keys before enabling traffic | Owner | **Yes** |
| **Medium** | **163/221 implemented endpoints not yet individually exercised by automated tests** | `ENDPOINT_TEST_COVERAGE.md` (`58/221` directly tested; `163/221` implemented-only) | Run smoke tests / expand endpoint tests for admin CRUD, choice-filling, and admissions detail routes before full traffic cutover | Developer / QA | **No (Recommended)** |
| **Low** | **External portal HTML notice scraping unverified against live portals** | `AnnouncementsSyncService.php` tested with fixture HTML; live portal structures vary | Run `php private/cron/sync_announcements.php` once on staging and inspect `logs/app.log` | Developer / Owner | **No** |
