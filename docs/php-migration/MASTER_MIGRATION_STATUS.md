# MyCollegio — Master PHP 8.2 + MariaDB Migration Status

- **Repository:** `Harsharya5426/MyCollegio-`
- **Active Migration Branch:** `migration-php` (never commit/merge to `main`)
- **Reference Implementation:** Node.js / Express (`server.js` + 21 route modules in `src/routes/`)
- **Target Runtime:** PHP 8.2 (`C:\xampp\php\php.exe` 8.2.12 locally) + MariaDB (`C:\xampp\mysql\bin\mysqld.exe` available locally for isolated testing; MilesWeb untouched)

## Route Parity Summary
- **Unique Node.js API Endpoints (`(METHOD, path)`):** `221` (`222` raw `router.*` registrations)
- **PHP API Route Entries (`Router.php`):** `59` (`57` matched to Node.js + `2` profile aliases `GET/PATCH /api/auth/profile`)
- **Tested (SQLite `:memory:` unit/regression):** `24`
- **Implemented (Needs Full Contract / MariaDB Verification):** `33`
- **Not Implemented (Remaining Node.js Endpoints):** `164`
- **Frontend `/api/*` Patterns (`public/`):** `140` (`41` matched by PHP path, `99` remaining)

## Phase Progress Tracker

| Phase | Scope | Status | Notes / Commit SHA |
| :---: | :--- | :---: | :--- |
| **Phase 0** | Baseline Audit, Inventory & Safe Checkpoint | **PASS** | Commit `973a712` on `migration-php` |
| **Phase 1** | PHP Architecture & Shared Hosting Compatibility | **PASS** | `Router.php` 405 Method Not Allowed, `page_guard.php`, `.htaccess`, 16/16 PHP suites |
| **Phase 2** | MariaDB Schema & Isolated MariaDB Integration | **PASS** | `schema.sql` (84 tables, 28 FKs, 58 indexes) + `001_baseline_seed.sql` + `5/5` `pdo_mysql` suites on `10.4.32-MariaDB` (`127.0.0.1:3307`); MilesWeb `11.4` pending cutover |
| **Phase 3** | Authentication, Sessions & Security Foundation | **PENDING** | Verify all 22+ auth routes against MariaDB & add missing auth tests |
| **Phase 4** | Core Platform APIs (164 remaining endpoints) | **PENDING** | Predictor, Admissions, Counselling, Choice Filling, Seniors, Reviews, Admin, CMS, Integration |
| **Phase 5** | Frontend Compatibility | **PENDING** | Verify all 140 frontend `/api/*` patterns against PHP |
| **Phase 6** | Integrations (Razorpay, Zoom, Gemini, Brevo) | **PENDING** | Orders/verify/refund/webhook, Zoom OAuth, Gemini feedback, Brevo |
| **Phase 7** | Competition Sync & Expiry + Announcements Sync | **PENDING** | Strict `UTC > deadline + 48h` & real `sync_announcements.php` |
| **Phase 8** | Uploads, Files, Notifications & Background Tasks | **PENDING** | Document download, video Range streaming, notifications preferences |
| **Phase 9** | Full Regression & Security Audit | **PENDING** | Full PHP + MariaDB + Security audit deliverables |
| **Phase 10** | MilesWeb Deployment Preparation (No Deploy) | **PENDING** | Package & checklists only; no deployment |
