# MyCollegio MariaDB 11.4 Database Package

## Contents
- `schema.sql` — Complete 84-table, 58-index InnoDB `utf8mb4_unicode_ci` schema.
- `migrations/001_initial_schema.sql` — Initial versioned migration matching `schema.sql`.
- `seed/001_baseline_seed.sql` — Idempotent baseline roles, provider sync state, and counselling authorities.

## cPanel Setup & Import (MilesWeb)
1. **Never touch the 8 existing databases.** Create a brand-new database (e.g. `mycollegio_db`) in **mPanel → Databases → Add Database**.
2. Create a dedicated user (e.g. `mycollegio_user`) with a strong password and assign privileges **only** to `mycollegio_db` (`SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, LOCK TABLES`).
3. Open **phpMyAdmin**, select `mycollegio_db`, open **Import**, upload `database/schema.sql` (`utf8mb4`), then import `database/seed/001_baseline_seed.sql`.

## Verification Queries
```sql
SELECT COUNT(*) AS table_count
FROM information_schema.tables
WHERE table_schema = DATABASE();
-- Expected: 84

SELECT code, name FROM counselling_authorities ORDER BY code;
SELECT provider_key, sync_status FROM provider_sync_state;
```

## Rollback
To roll back cleanly without touching any other database on MilesWeb:
- Restore the pre-deployment snapshot of `mycollegio_db` from **mPanel → Backups**, or drop only `mycollegio_db` after exporting a backup dump.
