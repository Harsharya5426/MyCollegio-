# MyCollegio — Test Execution Log

> All tests are executed locally against isolated test databases (`:memory:` SQLite or disposable local MariaDB). Never run tests against MilesWeb or production databases.

---

## Phase 0 — Baseline Execution (2026-12-08)

| Test ID | Description | Command | Environment | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **P0-NODE-01** | Node.js reference test suite | `npm test` | Windows, Node v24.16.0, `.env` Supabase PG + local SQLite | Reference baseline | `api.test.js` (6/6) & `announcements_cutoffs_predictor.test.js` (7/7) passed; `senior_videos.test.js`, `data_integration.test.js`, `ai_assistant_gemini.test.js` failed with `ECONNREFUSED 127.0.0.1:3000` (no live server running on port 3000) | **PARTIAL (Baseline Recorded)** |
| **P0-PHP-LINT** | PHP 8.2 syntax check across all 22 PHP files | `Get-ChildItem ... \| php.exe -l` | PHP 8.2.12 (`C:\xampp\php\php.exe`) | 0 syntax errors | 22/22 files: `No syntax errors detected` | **PASS** |
| **P0-PHP-UNIT** | PHP migration regression suite (Suites 1–15) | `C:\xampp\php\php.exe tests/php/run_tests.php` | PHP 8.2.12, SQLite `:memory:` PDO, mocked Brevo | 15/15 suites pass | `Completed: 15/15 PHP 8.2 migration test suites passed.` | **PASS (SQLite only)** |
| **P0-MDB-01** | Live local MariaDB 11.4 integration | Not yet executed | Local XAMPP MySQL/MariaDB detected (`C:\xampp\mysql\bin\mysqld.exe`) | Schema + CRUD + FK tests pass | Pending Phase 2 execution | **NOT RUN (Planned Phase 2)** |

---

## Phase 1 — PHP Architecture & Shared Hosting Compatibility (2026-12-08)

| Test ID | Description | Command | Environment | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **P1-ARCH-01** | Router 404/405, JSON error contract & `page_guard.php` direct access | `C:\xampp\php\php.exe tests/php/run_tests.php` (Suite 16) | PHP 8.2.12, SQLite `:memory:` | 404 on unknown path, 405 + `allowedMethods` on wrong method, 404 on direct `/page_guard.php` | `16/16` suites passed | **PASS** |
| **P1-PHP-LINT** | Syntax check on `Router.php` & `run_tests.php` | `php.exe -l` | PHP 8.2.12 | 0 syntax errors | `No syntax errors detected` | **PASS** |
