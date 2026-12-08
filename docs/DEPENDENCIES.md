# Dependency Inventory (`DEPENDENCIES.md`)

## 1. PHP 8.2 Runtime (MilesWeb Confirmed Extensions — Zero Composer Packages Required)
The migrated PHP 8.2 backend (`php-app/`) uses **zero external Composer packages**, eliminating vendor upload bloat and Composer/SSH dependency issues on shared hosting:

| Extension | Purpose | Classification | MilesWeb Status |
|---|---|---|---|
| `pdo_mysql` | MariaDB 11.4 prepared statements & transactions | Required (Production) | Confirmed available |
| `curl` | Brevo, Gemini, Brabble.ai, API.sh, Zoom outbound HTTPS | Required (Production) | Confirmed available |
| `openssl` | TLS verification & `random_bytes()` | Required (Production) | Confirmed available |
| `json` | JSON request/response parsing | Required (Production) | Confirmed available |
| `mbstring` | UTF-8 string sanitization | Required (Production) | Confirmed available |
| `fileinfo` | Upload MIME inspection | Required (Production) | Confirmed available |
| `pdo_sqlite` | Local automated PHP test runner (`tests/php/run_tests.php`) | Dev / Test only | Confirmed available |

## 2. Preserved Node.js Backend (`package.json` on `main`)
| Package | Version | Purpose | Classification |
|---|---|---|---|
| `express` | `^5.2.1` | Original Node.js HTTP server | Reference / Rollback |
| `cors` | `^2.8.6` | Origin allowlist middleware | Reference / Rollback |
| `pg` | `^8.23.1` | PostgreSQL driver | Reference / Rollback |
| `sqlite3` | `^6.0.1` | Local SQLite driver (1 transitive `tar` dev/build advisory) | Reference / Rollback |
| `@supabase/supabase-js` | `^2.120.0` | Supabase SDK | Reference / Rollback |
