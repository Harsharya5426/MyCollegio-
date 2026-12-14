# Database Architecture

MyCollegio uses a unified query abstraction (`src/db/sqlite.js`) that routes SQL queries to **Supabase PostgreSQL** in staging/production or **SQLite 3** in local development and tests.

## Engine Selection (`usePostgres()` in `src/db/sqlite.js`)
1. **Test Isolation Guard:** If `NODE_ENV === 'test'`, `NODE_TEST_CONTEXT` is set, or `SQLITE_PATH` / `DB_PATH` contains `test_`, PostgreSQL is **blocked** (unless `ALLOW_TEST_POSTGRES=true`), ensuring automated tests never touch live Supabase.
2. **Staging & Production Fail-Fast Guard:** When `NODE_ENV` is `staging` or `production`, a valid `postgres(ql)://...` `DATABASE_URL` is **mandatory**. Missing or malformed `DATABASE_URL` throws a fatal startup error without printing credentials and without falling back to SQLite.
3. **Local Development Fallback:** In `NODE_ENV=development`, missing `DATABASE_URL` falls back to local SQLite (`mycollegio.db`).
4. **Lazy `sqlite3` Loading:** `require('sqlite3')` is only executed inside `getDb()` when SQLite mode is active, avoiding native `GLIBC_2.38` binary errors on Render Linux containers when running in PostgreSQL mode.

## SQL Compatibility Layer (`src/db/postgres.js`)
- Translates SQLite `?` placeholders into `$1, $2, ...`.
- Translates `datetime('now')` to `CURRENT_TIMESTAMP` and `datetime(expr)` to `(expr)::timestamptz`.
- Translates SQLite `INSERT OR IGNORE` / `ON CONFLICT` idioms and `PRAGMA` compatibility helpers where used.

See also: [Schema Overview](../database/schema-overview.md) · [Seed Management](../database/seed-management.md)
