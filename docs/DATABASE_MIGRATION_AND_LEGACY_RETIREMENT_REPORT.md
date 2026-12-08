# Database Migration & Legacy Retirement Report

> **MIGRATION GATE STATUS: STOP — DO NOT DISCONNECT OR DELETE SUPABASE / POSTGRESQL / SQLITE.**
> MyCollegio has **NOT** completed migration to MariaDB/MySQL as its sole operational database. Several mandatory pre-retirement checks in Section 6 have not been met.

---

## 1. Original vs Target Database Architecture

- **Original / Currently Active Operational Databases (Node.js Backend):**
  1. **Supabase PostgreSQL** (`DATABASE_URL` in `.env`, `src/db/postgres.js`, `database/supabase_schema.sql`, `pg ^8.23.1`) + **Supabase Storage helper** (`src/db/supabase.js`, `@supabase/supabase-js ^2.120.0`).
  2. **SQLite 3** (`mycollegio.db`, `src/db/sqlite.js`, `sqlite3 ^6.0.1`) — local development fallback and test database.
- **Target MariaDB 11.4.14 Architecture (PHP 8.2 Branch `migration-php`):**
  - `database/schema.sql` (84 tables, 58 indexes, InnoDB `utf8mb4_unicode_ci`) + `database/seed/001_baseline_seed.sql`.
  - `php-app/private/core/Database.php` (PDO `pdo_mysql` with SQLite test mode).

---

## 2. Inventory of Legacy Databases & Dependencies

| Component / File | Legacy Dependency | Purpose | Status |
|---|---|---|---|
| `src/db/postgres.js` | `pg`, `DATABASE_URL` | Primary Node.js PostgreSQL pool & SQL translator | **ACTIVE (Do Not Remove)** |
| `src/db/sqlite.js` | `sqlite3`, `mycollegio.db` | Unified DB abstraction, schema init, local SQLite fallback | **ACTIVE (Do Not Remove)** |
| `src/db/supabase.js` | `@supabase/supabase-js` | `uploadToSupabaseStorage()` bucket helper | **ACTIVE (Independent Storage Service)** |
| `src/config/env.js` | `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SQLITE_PATH` | DB & Supabase configuration | **ACTIVE (Do Not Remove)** |
| `.env` | `DATABASE_URL`, `SUPABASE_*`, `SQLITE_PATH` | Live local/Supabase connection | **ACTIVE (Do Not Remove)** |

---

## 3. Section 6 Pre-Disconnection Mandatory Checklist

| Mandatory Condition | Status | Evidence / Reason |
|---|---|---|
| Schema files generated for MariaDB (`database/schema.sql`, `seed/001_baseline_seed.sql`) | **COMPLETED** | 84 tables & 58 indexes generated from `src/db/sqlite.js`. |
| Live MariaDB 11.4.14 schema import & row/FK verification | **BLOCKED / FAILED** | Local port 3306 rejected XAMPP `mysql.exe` (`caching_sha2_password.dll` missing); MilesWeb `mycollegio_db` not yet created/imported. |
| Data transfer from Supabase PostgreSQL → MariaDB | **FAILED (Not Started)** | No live MariaDB target DB provisioned yet; live user/cutoff/opportunity rows still reside in Supabase. |
| Full application migration to MariaDB/MySQL | **FAILED (Partial)** | Node.js app (`server.js`, 21 routes, 16 services) still uses PostgreSQL/SQLite; `php-app/` covers core routes but not all secondary routes (`senior-videos`, `documents`, `choice-filling`, `zoom`, full `admin` CRUD). |
| Scheduled tasks executed against live MariaDB | **BLOCKED** | `php-app/private/cron/sync_opportunities.php` (6h) & `sync_announcements.php` (12h) pass `php -l` and SQLite tests, but have not executed against MilesWeb MariaDB. |
| Restorable backups of both old & new DBs verified | **REQUIRES APPROVAL** | No live `pg_dump` export of Supabase or MariaDB dump has been taken yet. |
| Agreed verification period on MariaDB completed | **FAILED** | Not yet deployed to MilesWeb. |

---

## 4. Scheduled Tasks Migration Status

- **6-Hour Competition Sync + 48h UTC Expiry (`0 */6 * * *`):** Migrated in `php-app/private/cron/sync_opportunities.php` (uses `GET_LOCK` advisory locking and strict `>48h` deletion). Verified on PHP 8.2 + SQLite (`tests/php/run_tests.php`), **NOT YET VERIFIED** against live MilesWeb MariaDB 11.4.14.
- **12-Hour Official Announcements (`0 */12 * * *`):** Migrated in `php-app/private/cron/sync_announcements.php` (placeholder/cache check — full portal scrapers from `src/services/announcements_service.js` still need porting if switching off Node.js).
- **Existing MilesWeb WordPress Cron Jobs (`justbin.info` & `public_html`):** **UNTOUCHED / PRESERVED**.

---

## 5. Legacy Database Retirement Recommendation

- **Recommendation:** **DO NOT** disconnect, modify, or delete your **Supabase project**, **`DATABASE_URL`**, or **`mycollegio.db`** at this stage.
- **Required Next Steps Before Any Retirement Can Be Considered:**
  1. Provision dedicated `mycollegio_db` + `mycollegio_user` on MilesWeb MariaDB 11.4.14 (never touching the 8 existing databases).
  2. Import `database/schema.sql` and `database/seed/001_baseline_seed.sql` via phpMyAdmin and verify all 84 tables.
  3. Complete any remaining secondary PHP controllers (`senior-videos`, `documents`, `choice-filling`, `zoom`, `admin`) or keep Node.js + Supabase if staying on Path A.
  4. Export and verify a full `pg_dump` backup of Supabase PostgreSQL, migrate data to MariaDB, run a verification period, and obtain your explicit approval before retiring Supabase.
