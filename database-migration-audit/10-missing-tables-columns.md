# Table-by-Table Gap Report (PostgreSQL vs MariaDB)

- **PostgreSQL Tables (`database/supabase_schema.sql`):** **84**
- **MariaDB Tables (`database/schema.sql`):** **86**
- **PostgreSQL Tables Missing from MariaDB:** **0** (`None`)
- **PostgreSQL Columns Missing from MariaDB:** **0** (`None` — `9` live Supabase columns on `users` [`5`], `counselling_services` [`1`], and `cutoff_records` [`3`] were added to `database/schema.sql` and `02-mariadb-schema.sql`)
- **MariaDB-Only Tables (Added for PHP Migration & Payment Safety):** **2**
  1. `coupon_reservations` — Transactional coupon hold table preventing concurrent global/per-user limit bypass before Razorpay capture.
  2. `payment_reconciliations` — Durable audit/refund reconciliation queue for late payments arriving after reservation expiry or ambiguous refund gateway outcomes.
- **Additional MariaDB Columns on Existing Tables:**
  - `payments.refund_id` (`VARCHAR(255) NULL`) and `payments.refund_status` (`VARCHAR(60) DEFAULT 'none'`) added for two-phase Razorpay Refund API verification.
- **PostgreSQL `TEXT` -> MariaDB `VARCHAR` Audit (`180` columns):**
  - `34` are `PRIMARY KEY` or `UNIQUE`-constrained columns where InnoDB requires bounded `VARCHAR(120..255)` instead of unbounded `TEXT`.
  - `92` are `VARCHAR(500)` and `54` are non-unique `VARCHAR(100..255)` (including `cutoff_records.college_name VARCHAR(120)`, `documents.student_email VARCHAR(120)`, `pending_registrations.email VARCHAR(120)`, `notifications.user_email VARCHAR(120)`).
  - **Lossy Conversion Guard:** Before any approved PG -> MariaDB data import, run `SELECT MAX(CHAR_LENGTH(col))` on every `TEXT -> VARCHAR` column to confirm zero source values exceed the target `VARCHAR(n)` bound (otherwise widen non-keyed columns such as `cutoff_records.college_name` to `VARCHAR(255)`/`TEXT` prior to import).
