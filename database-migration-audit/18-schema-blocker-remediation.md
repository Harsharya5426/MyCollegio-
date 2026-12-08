# Schema Blocker Remediation & Verification Report

> **AUDIT & SAFETY NOTICE:** This remediation updated repository MariaDB DDL, documentation, and isolated local tests only. No live Supabase connection was made, no production database or `.env` was accessed, no MilesWeb or WordPress configuration was changed, no application business logic was modified, and nothing was committed or pushed.

**Date (UTC):** 2026-12-08  
**Branch:** `migration-php`

---

## 1. Before / After Remediation of the 3 Blocked Tables (9 Columns)

| Table | Column | PostgreSQL Source (`supabase_inventory.json` / `supabase_schema.sql`) | MariaDB Before (`schema.sql` & `02-mariadb-schema.sql`) | MariaDB After (`schema.sql` & `02-mariadb-schema.sql`) |
| :--- | :--- | :--- | :--- | :--- |
| `users` | `mobile_verified` | `integer NULL DEFAULT 0` | *Missing* | `INT NULL DEFAULT 0` |
| `users` | `terms_accepted` | `integer NULL DEFAULT 0` | *Missing* | `INT NULL DEFAULT 0` |
| `users` | `terms_version` | `text NULL` | *Missing* | `TEXT NULL` |
| `users` | `privacy_version` | `text NULL` | *Missing* | `TEXT NULL` |
| `users` | `terms_accepted_at` | `timestamp with time zone NULL` | *Missing* | `DATETIME NULL DEFAULT NULL` |
| `counselling_services` | `usp_points` | `text NULL` | *Missing* | `TEXT NULL` |
| `cutoff_records` | `stream` | `text NULL` | *Missing* | `TEXT NULL` |
| `cutoff_records` | `institute_type` | `text NULL` | *Missing* | `TEXT NULL` |
| `cutoff_records` | `verified_by` | `text NULL` | *Missing* | `TEXT NULL` |

### Files Updated
- [database/schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database/schema.sql): added all `9` columns to `users`, `cutoff_records`, and `counselling_services`.
- [02-mariadb-schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/02-mariadb-schema.sql): added all `9` columns identically to match `database/schema.sql`.
- [10-missing-tables-columns.md](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/10-missing-tables-columns.md): updated gap note to reflect `0` missing PostgreSQL columns.
- [mariadb_integration_test.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/tests/php/mariadb_integration_test.php): added **Suite 11** regression tests for all `9` remediated columns plus `NULL password_hash` login handling.

---

## 2. Schema, Foreign Key, Index & `AUTO_INCREMENT` Verification

- **84-Table Source-to-Target Parity (`audit_84_tables.js`):**
  - `totalTables: 84` (`53` populated, `31` empty, `1,699` total rows), `mariaTableCount: 86`, **`tablesWithMissingInMaria: []` (`0` missing tables, `0` missing columns)**.
- **Isolated MariaDB `10.4.32-MariaDB` Clean DDL Load (`verify_ddl_mariadb.php` against `02-mariadb-schema.sql`):**
  - `verifyTables: 86`
  - `verifyFks: 28`
  - `verifyIndexes: 210` (index entries across `86` tables)
  - `verifyAutoIncCols: 82`
  - **`AUTO_INCREMENT` Gap Test (`gapNextId: 7`):** Inserted `users.id = 6`, ran `ALTER TABLE users AUTO_INCREMENT = 7`, inserted next row, and confirmed MariaDB assigned `id = 7`.

---

## 3. Additional Required Investigations

1. **Original Node.js `scrypt` Hash Compatibility in PHP:**
   - [auth_service.js](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/src/services/auth_service.js) generates `salt = crypto.randomBytes(16).toString('hex')` and `crypto.scryptSync(password, salt, 64).toString('hex')`, stored as `<32hex>:<128hex>`.
   - [PasswordService.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/services/PasswordService.php) detects this via `isLegacyScrypt()` and [AuthController.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/controllers/AuthController.php) returns HTTP `403` (`code: 'LEGACY_SCRYPT_RESET_REQUIRED'`), directing the `3` `scrypt` users to `/api/auth/forgot-password` -> `/api/auth/reset-password` (re-hashing to `PASSWORD_BCRYPT` cost `12`). PHP 8.2 does not natively verify Node.js `crypto.scryptSync` without an external extension/FFI, so preserving hashes byte-for-byte and using the existing self-service reset flow (with live Brevo OTP active) preserves business rules.
2. **User with `NULL` `password_hash`:**
   - Verified in `AuthController::login()` (`PasswordService::verify($password, '')`): returns `valid = false`, increments `failed_login_attempts`, and returns `401 Invalid email or password.` (locking for `15` minutes after `5` failed attempts). This user must complete `/api/auth/forgot-password` -> `/api/auth/reset-password` (or admin intervention) after migration.
3. **All `205` `TEXT`-to-`VARCHAR` Conversions:**
   - Distribution across `02-mariadb-schema.sql`: `VARCHAR(100)`: `1`, `VARCHAR(120)`: `44`, `VARCHAR(150)`: `1`, `VARCHAR(255)`: `49`, `VARCHAR(500)`: `110` (`205` total; `37` columns `< 255` chars are in populated tables such as `cutoff_records.college_name VARCHAR(120)`, `opportunities.category VARCHAR(120)`, `pending_registrations.email VARCHAR(120)`).
   - **Remaining Unverified Item:** Exact `MAX(CHAR_LENGTH(col))` on live Supabase rows could not be queried here (no live Supabase queries allowed). Run `MAX(CHAR_LENGTH(col))` during approved export before import.
4. **The `14` `senior_experience_videos` Records & Asset Dependencies:**
   - [SecondaryController.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/controllers/SecondaryController.php) reads `video_url` and `thumbnail_url` from `senior_experience_videos` and never reads `video_filename` from local disk (`php-app/private/storage` and `public/uploads` do not exist locally).
   - **Remaining Unverified Item:** Whether any of the `14` Supabase rows rely on `video_filename` rather than reachable external `video_url` values remains **UNVERIFIED** until approved export.

---

## 4. Exact Test Results

- `audit_84_tables.js`: `totalTables: 84`, `mariaTableCount: 86`, `tablesWithMissingInMaria: []` (**PASS**).
- `verify_ddl_mariadb.php` (`10.4.32-MariaDB`, `127.0.0.1:3307`): `86` tables, `28` FKs, `210` index entries, `82` `AUTO_INCREMENT` columns, `gapNextId: 7` (**PASS**).
- `C:\xampp\php\php.exe tests\php\mariadb_integration_test.php`: **`Completed: 11/11 MariaDB integration test suites passed on 10.4.32-MariaDB.`** (including Suite 11 schema-blocker regression tests).
- `C:\xampp\php\php.exe tests\php\run_tests.php`: **`Completed: 23/23 PHP 8.2 migration test suites passed.`**
