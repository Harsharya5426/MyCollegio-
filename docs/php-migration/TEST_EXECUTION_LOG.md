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

---

## Phase 2 — MariaDB Database Implementation (2026-12-08)

| Test ID | Description | Command | Environment | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **P2-MDB-SCHEMA** | Import `database/schema.sql` & `001_baseline_seed.sql` into disposable local MariaDB | `mysql.exe -h 127.0.0.1 -P 3307 mycollegio_test < ...` | `10.4.32-MariaDB` (isolated XAMPP datadir) | 84 tables, 28 FKs, 58 indexes, 0 errors | 84 tables, 28 FKs, 58 indexes, 0 errors | **PASS** |
| **P2-MDB-INTEG** | Real `pdo_mysql` integration suite (schema, rollback, FK, Auth/OTP, Profile, Docs, AI, Expiry, Webhook) | `C:\xampp\php\php.exe tests/php/mariadb_integration_test.php` | PHP 8.2.12 + `pdo_mysql` + `10.4.32-MariaDB` | 5/5 suites pass | `Completed: 5/5 MariaDB integration test suites passed on 10.4.32-MariaDB.` | **PASS** |

---

## Phase 3 — Authentication, Sessions & Security Foundation (2026-12-08)

| Test ID | Description | Command | Environment | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **P3-AUTH-01** | `verify-email`, `resend-verification`, `google`, `demo-login`, `role-upgrade`, rate-limit `429` | `C:\xampp\php\php.exe tests/php/run_tests.php` (Suite 17) | PHP 8.2.12, SQLite `:memory:` | All 17/17 suites pass | `Completed: 17/17 PHP 8.2 migration test suites passed.` | **PASS** |
| **P3-MDB-01** | Auth/OTP, Profile, Legacy Recovery & Security on live MariaDB | `C:\xampp\php\php.exe tests/php/mariadb_integration_test.php` | PHP 8.2.12 + `10.4.32-MariaDB` | 5/5 suites pass | `Completed: 5/5 MariaDB integration test suites passed on 10.4.32-MariaDB.` | **PASS** |

---

## Phases 4–10 — Complete Platform, Integrations, Cron, Regression & Release Readiness (2026-12-08)

| Test ID | Description | Command | Environment | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **P4-P9-LINT** | PHP 8.2 syntax check across all 26 PHP files | `Get-ChildItem php-app,tests,scripts \| php.exe -l` | PHP 8.2.12 | 0 syntax errors | 26/26 files clean | **PASS** |
| **P4-P9-UNIT** | Full 17-suite SQLite regression suite | `C:\xampp\php\php.exe tests/php/run_tests.php` | PHP 8.2.12, SQLite `:memory:` | 17/17 suites pass | `Completed: 17/17 PHP 8.2 migration test suites passed.` | **PASS** |
| **P4-P9-MDB** | Full 10-suite live MariaDB integration suite (Predictor, Admissions, CMS, Opportunities, Payments/Coupons/Refunds, Seniors/Zoom Double-Booking, Choice-Filling, Docs Download, Videos, AI Feedback, Admin/Integration, Announcements) | `C:\xampp\php\php.exe tests/php/mariadb_integration_test.php` | PHP 8.2.12 + `10.4.32-MariaDB` (`127.0.0.1:3307`) | 10/10 suites pass | `Completed: 10/10 MariaDB integration test suites passed on 10.4.32-MariaDB.` | **PASS** |
