# Table-by-Table Gap Report (PostgreSQL vs MariaDB)

- **PostgreSQL Tables (`database/supabase_schema.sql`):** **84**
- **MariaDB Tables (`database/schema.sql`):** **86**
- **PostgreSQL Tables Missing from MariaDB:** **0** (`None`)
- **PostgreSQL Columns Missing from MariaDB:** **0** (`None`)
- **MariaDB-Only Tables (Added for PHP Migration & Payment Safety):** **2**
  1. `coupon_reservations` — Transactional coupon hold table preventing concurrent global/per-user limit bypass before Razorpay capture.
  2. `payment_reconciliations` — Durable audit/refund reconciliation queue for late payments arriving after reservation expiry or ambiguous refund gateway outcomes.
- **Additional MariaDB Columns on Existing Tables:**
  - `payments.refund_id` (`VARCHAR(255) NULL`) and `payments.refund_status` (`VARCHAR(60) DEFAULT 'none'`) added for two-phase Razorpay Refund API verification.
