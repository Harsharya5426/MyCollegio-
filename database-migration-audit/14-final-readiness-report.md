# Supabase PostgreSQL -> MariaDB Migration Readiness Report

- **Branch / Commit Audited:** `migration-php` at `96e702c259c984a7184bf8804f220ea13857e460`
- **Live Supabase Access Available:** **No** (audit & export derived from repository `database/supabase_schema.sql`, `src/db/*`, and `database/schema.sql`).

## Readiness Statuses

| Gate | Status | Evidence |
| :--- | :---: | :--- |
| **SCHEMA INVENTORY COMPLETE** | **COMPLETE** | `84` PG tables, `1,000` cols, `26` FKs, `80` sequences; `86` MariaDB tables, `1,179` cols, `28` FKs, `61` indexes |
| **SCHEMA MAPPING COMPLETE** | **COMPLETE** | `29` PG->MariaDB type mappings, `156` timestamp columns audited, `0` missing PG tables/columns |
| **CODE COMPATIBILITY VERIFIED** | **COMPLETE** | `226/226` PHP endpoints + `13/13` security checks + `10/10` DB checks passed on `10.4.32-MariaDB` |
| **DATA MIGRATION PLAN READY** | **COMPLETE** | Ordered FK load, UTC `TIMESTAMPTZ` export, `AUTO_INCREMENT` sync, and validation SQL documented |
| **ISOLATED MIGRATION TEST PASSED** | **COMPLETE (Schema/App)** | `10/10` integration + `6/6` multi-process concurrency + `22/22` SQLite passed on isolated `10.4.32-MariaDB` *(live PG data dump import not executed without live Supabase access)* |
| **MILESWEB MIGRATION READY** | **NOT READY (BLOCKED)** | `11.4.14-MariaDB`, PHP 8.2 extensions, `mod_rewrite`, CLI path, and live browser UI remain `UNVERIFIED` |
| **PRODUCTION MIGRATION APPROVED** | **NOT APPROVED** | Awaiting explicit owner review and approval |
