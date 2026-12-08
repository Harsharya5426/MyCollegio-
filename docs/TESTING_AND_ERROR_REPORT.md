# MyCollegio — Testing & Error Report

## A. All Errors Discovered

| Issue ID | Category | Severity | Description | Root Cause | Affected Files | Reproduction | Fix Applied | Regression Test | Verification | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| `ERR-001` | Database / PostgreSQL | **Critical** | `COUNT(*)` returned as string `'0'` in `pg`, causing all 24 `count === 0` seeder checks in `sqlite.js` and `seed_admissions_data.js` to skip seeding on Supabase PostgreSQL. | `node-postgres` returns `int8` (OID 20) as string by default. | `src/db/postgres.js`, `src/db/seed_admissions_data.js`, `src/db/sqlite.js` | Boot against Supabase PostgreSQL and call `GET /api/admissions/overview`. | Added `types.setTypeParser(20, ...)` in `src/db/postgres.js`. | `tests/national_counselling_expansion.test.js` | Re-ran `national_counselling_expansion.test.js` (11/11 passed). | **Resolved** |
| `ERR-002` | Database / Schema Drift | **Critical** | `initDB()` failed during `seedDatabase()` on Supabase PostgreSQL with `column "module" of relation "external_sources" does not exist` and `column "prize_pool" of relation "hackathons" does not exist`. | `supabase_schema.sql` lacked columns added later to SQLite migrations. | `src/db/postgres.js` | Run `initDB()` against existing Supabase DB. | Added `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements in `initPostgresDB()`. | `tests/national_counselling_expansion.test.js` | Re-ran `national_counselling_expansion.test.js` (11/11 passed). | **Resolved** |
| `ERR-003` | Database / SQL Dialect | **High** | `seedNationalAdmissionsData()` failed on PostgreSQL with `column "is_active" is of type boolean but expression is of type integer`. | `seed_admissions_data.js` inserted `1`/`0` into PostgreSQL `BOOLEAN` columns. | `src/db/seed_admissions_data.js` | Run `seedNationalAdmissionsData()` on PostgreSQL. | Replaced `1` with `TRUE` and `s.is_revised` with `Boolean(s.is_revised)`. | `tests/national_counselling_expansion.test.js` | Re-ran `national_counselling_expansion.test.js` (11/11 passed). | **Resolved** |
| `ERR-004` | Tests / Compatibility | **Medium** | `opportunity_discovery.test.js` #2 and `national_counselling_expansion.test.js` #1/#6 failed on PostgreSQL due to `PRAGMA`, `sqlite_master`, and `is_revised === 1`. | Tests assumed SQLite-only metadata queries and integer booleans. | `tests/opportunity_discovery.test.js`, `tests/national_counselling_expansion.test.js` | Run both tests with `DATABASE_URL` pointing to PostgreSQL. | Added `information_schema` branch when `DATABASE_URL` is set and `Boolean(s.is_revised)`. | Same test files | `national_counselling_expansion.test.js` 11/11 passed; `opportunity_discovery.test.js` #2 passed. | **Resolved** |
| `ERR-005` | Tests / Auth Hardening | **Medium** | `tests/api.test.js` (#3, #6) and `tests/supabase_modules.test.js` (#5, #6) failed with `401` after `requireAuth` was enforced on `/api/ai/chat`, `/api/payments/*`, and `/api/counselling-services/purchase/verify`. | Older tests sent unauthenticated requests to newly protected endpoints. | `tests/api.test.js`, `tests/supabase_modules.test.js` | Run `api.test.js` or `supabase_modules.test.js`. | Updated tests to include `Authorization: Bearer <token>`. | Same test files | `api.test.js` 6/6 passed; `supabase_modules.test.js` 14/14 passed. | **Resolved** |
| `ERR-006` | Auth Policy Conflict | **Medium** | `rbac_auth.test.js` (#4, #5) and `enhancements_e2e.test.js` (#3) fail (`200 !== 403`) because `auth_service.js` auto-approves mentors (`approval_status = 'approved'`) on OTP verification while older tests expect `403` pending approval. | Product behavior was updated for `auth_redirect_loop.test.js` #6 without updating older test assertions or adding a config toggle. | `src/services/auth_service.js`, `tests/rbac_auth.test.js`, `tests/enhancements_e2e.test.js` | Run `rbac_auth.test.js` or `enhancements_e2e.test.js`. | None (awaiting your decision on auto-approve vs admin-gate for mentors). | Existing tests | Observed failing in isolated runs. | **Open** |
| `ERR-007` | Tests / Date Drift | **Low** | `opportunity_discovery.test.js` #4 expects `'Open'` for hardcoded `2026-12-10` deadline, which is now `'Closing Soon'` (`<= 7` days from `2026-12-06`). | Hardcoded calendar date in test fixture. | `tests/opportunity_discovery.test.js` | Run `opportunity_discovery.test.js`. | None (documented). | Existing test | Observed failing in isolated run. | **Open** |
| `ERR-008` | Tests / Fixture Setup | **Low** | `senior_videos.test.js` #10 throws `Cannot read properties of undefined (reading 'id')` when no `role = 'senior'` user exists in `users`. | Test assumes a pre-seeded senior user row in `users`. | `tests/senior_videos.test.js` | Run `senior_videos.test.js` against DB without a `senior` user row. | None (documented). | Existing test | Observed failing in isolated run. | **Open** |
| `ERR-009` | Env / Startup Guard | **Informational** | `node server.js` exits with `FATAL: PAYMENT_PROVIDER=mock is not allowed in production` when `.env` has `NODE_ENV=production` + `PAYMENT_PROVIDER=mock`. | Expected security guard in `src/config/env.js`. | `.env`, `src/config/env.js` | Run `node server.js` with `.env` defaults. | None (working as designed). | `tests/security_hardening.test.js` | Verified by `security_hardening.test.js`. | **Resolved** (by design) |
| `ERR-010` | Dependencies | **High** | `npm audit --omit=dev` reports 1 high advisory (`tar`, transitive build dependency of `sqlite3`/`node-gyp`). | Upstream `sqlite3` build dependency. | `package.json` | Run `npm audit --omit=dev`. | None (no safe non-breaking fix without replacing `sqlite3`). | N/A | Observed in `npm audit`. | **Blocked** |

---

## B. Successfully Resolved Errors
- `ERR-001`, `ERR-002`, `ERR-003`, `ERR-004`, `ERR-005` (all verified by re-running the affected test suites).

## C. Partially Resolved Errors
- None.

## D. Unresolved Errors
- `ERR-006` (Mentor auto-approval vs pending-approval test conflict — requires product decision before altering `auth_service.js` or older tests).
- `ERR-007` (Hardcoded `2026-12-10` fixture date in `opportunity_discovery.test.js` #4).
- `ERR-008` (Missing `senior` user row precondition in `senior_videos.test.js` #10).

## E. Blocked Issues
- `ERR-010` (`tar` build-time advisory inside `sqlite3`/`node-gyp`).

## F. Pre-Existing Failures
- `ERR-001`, `ERR-002`, `ERR-003`, `ERR-006`, `ERR-007`, `ERR-008`, `ERR-010` existed before this testing audit; `tests/data_integration.test.js` and `tests/ai_assistant_gemini.test.js` also depend on an external `localhost:3000` server and `data_integration.test.js` timed out / was cancelled during isolated re-run.

## G. Tests Not Performed
- Live Razorpay real-money checkout, live Brevo production bulk email, live Zoom OAuth meeting creation with real credentials, and interactive browser DevTools responsive/mobile rendering across all 12 HTML pages (static DOM/event-handler audit was run via `npm run audit` and `npm run lint`).
- `tests/data_integration.test.js` and `tests/ai_assistant_gemini.test.js` were not re-run to completion after the PostgreSQL schema fix.

## H. Regression Findings
- No regressions were introduced by the fixes: `npm run lint` (`0` errors), `npm run audit` (`0` missing event handlers), `api.test.js` (`6/6`), `supabase_modules.test.js` (`14/14`), `national_counselling_expansion.test.js` (`11/11`), `production_readiness.test.js` (`7/7`), `announcements_cutoffs_predictor.test.js` (`7/7`), `hackathons_cache_12h.test.js` (`4/4`), `brabble_integration.test.js` (`4/4`), `hackathons_6h_expiry.test.js` (`8/8`), `auth_redirect_loop.test.js` (`6/6`), `shared_otp_csrf.test.js` (`4/4`), `predictor_csrf_e2e.test.js` (`5/5`), `security_hardening.test.js` (`6/6`), `cors_proxy_e2e.test.js` (`5/5`), and `tests/php/run_tests.php` (`7/7`) all passed.
