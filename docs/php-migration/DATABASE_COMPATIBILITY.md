# MyCollegio — MariaDB 11.4 Database Compatibility Report

> **Target Database:** `justbine1_mycollegio_db` (MariaDB 11.4, `utf8mb4_unicode_ci`, 84 tables, 28 foreign keys, 58 indexes) generated from `database/schema.sql`.

## 1. Executive Finding
**All 84 tables exist in `database/schema.sql`,** so **no destructive changes to MilesWeb are needed**. Static cross-checking of `php-app/private/` against `database/schema.sql` revealed column mismatches across 8 tables (`user_sessions`, `pending_registrations`, `documents`, `seniors`, `chat_conversations`, `ai_interactions`, `opportunities`, `opportunity_expiry_audit_logs`).

**Phase 1 Update:** All identified mismatches in existing PHP controllers, services, and `tests/php/run_tests.php` DDL have been aligned to `database/schema.sql`. Note that `chat_messages` (`sender`, `message`) is not yet queried by `AiController.php` (remaining for Phase 5/AI expansion). Live MariaDB 11.4 runtime execution remains pending because PHP CLI and MariaDB are not installed locally.

---

## 2. Exact Column Mismatches (PHP Queries vs. `database/schema.sql`)

| Table | PHP Currently Queries/Inserts | Canonical Column(s) in `database/schema.sql` | Affected PHP File(s) |
| :--- | :--- | :--- | :--- |
| **`user_sessions`** | `token_hash`, `last_active_at` | `token_jti`, `last_activity_at` | `AuthMiddleware.php`, `AuthController.php` |
| **`pending_registrations`** | `registration_token`, `accepted_terms`, `status` | `verification_token_hash`, `terms_accepted` (+ required `NOT NULL`: `mobile_number`, `terms_version`, `privacy_version`, `terms_accepted_at`), `email_verified`, `email_delivery_status` | `AuthController.php` |
| **`documents`** | `user_id`, `stored_path`, `file_size` | `student_email`, `stored_filename`, `size_bytes` (no `user_id` column) | `SecondaryController.php` |
| **`seniors`** | `verification_status` | `is_verified`, `status` (no `verification_status` column) | `PlatformController.php` (`publicStats`) |
| **`chat_conversations`** | `domain_hint` | `domain` | `AiController.php` |
| **`chat_messages`** | `role`, `content` | `sender`, `message` | `AiController.php` |
| **`opportunity_expiry_audit_logs`** | `opportunity_id`, `source_platform`, `expired_at` | `record_id`, `source_table` (`NOT NULL`), `provider`, `grace_period_expired_at` (`NOT NULL`), `deleted_at` | `OpportunitySyncService.php` |

---

## 3. Additional MariaDB 11.4 Compatibility Notes for Upcoming PHP Porting
1. **Upsert Syntax:** Node.js uses SQLite `INSERT OR IGNORE` / `INSERT OR REPLACE` and PostgreSQL `ON CONFLICT DO NOTHING`. In MariaDB 11.4, PHP must use `INSERT IGNORE INTO ...` or `INSERT INTO ... ON DUPLICATE KEY UPDATE ...`.
2. **UTC Date/Time Functions:**
   - Replace SQLite `datetime('now')` / `date('now')` with MariaDB `UTC_TIMESTAMP()` / `CURRENT_TIMESTAMP` (since `Database.php` runs `SET time_zone = '+00:00'`).
   - All deadline comparisons (including the 48-hour strict expiry rule) must compare UTC timestamps explicitly.
3. **Boolean Types:** MariaDB stores booleans as `TINYINT(1)` (`0`/`1`); bind integer `0`/`1` in PDO rather than PHP `false`/`true` strings.
4. **Transactions & Advisory Locks:**
   - `Database::transaction()` wraps `beginTransaction()` / `commit()` / `rollBack()`. Note that DDL statements cause implicit commits in MariaDB, so never run DDL inside transactions.
   - `Database::advisoryLock()` uses MariaDB `GET_LOCK(?, ?)` / `RELEASE_LOCK(?)` for cron concurrency safety.
5. **Schema Changes Required?**
   - **Recommended:** **0 live schema changes.** Update the PHP queries and `tests/php/run_tests.php` test DDL to match the canonical `database/schema.sql` column names.
   - If any future feature requires a new column/index, create a versioned, additive `database/migrations/003_*.sql` migration and test it against an isolated local MariaDB 11.4 instance first.
