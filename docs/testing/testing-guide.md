# Testing Guide

MyCollegio uses Node.js's built-in test runner (`node --test`) with automatic SQLite test isolation.

## Test Database Isolation
In `src/db/sqlite.js`:
- `usePostgres()` automatically blocks live PostgreSQL connections whenever `NODE_ENV=test`, `NODE_TEST_CONTEXT` is set (automatically set by `node --test`), or `SQLITE_PATH` / `DB_PATH` contains `test_`.
- Suites spin up ephemeral HTTP servers on `127.0.0.1:0` and clean up their `test_*.db` files in `after()` hooks.

## Running Tests
```bash
# Run an individual suite
node --test tests/api.test.js

# Run authentication & RBAC suites
node --test tests/rbac_auth.test.js tests/security_hardening.test.js tests/shared_otp_csrf.test.js
node tests/auth_redirect_loop.test.js

# Run code lint check
npm run lint
```

> [!NOTE]
> Cold Windows SQLite seeding in `tests/api.test.js` can take ~25–75 seconds on the first test; avoid setting a `--test-timeout` shorter than `30000` ms when running `api.test.js`.
