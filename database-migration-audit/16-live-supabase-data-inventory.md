# Live Supabase PostgreSQL Data Inventory & Pre-Migration Audit

> **SECURITY & PRIVACY NOTICE:** This report was generated from strictly **READ-ONLY** metadata and aggregate queries (`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`). Zero credentials, connection strings, names, email addresses, phone numbers, OTPs, tokens, or password hashes are included. No database records, schemas, RLS policies, or production settings were modified.

**Audit Date (UTC):** 2026-12-08  
**Working Branch:** `migration-php`  
**Final Status:** `DATA EXPORT NOT READY` *(Live Supabase PostgreSQL read-only access and full inventory succeeded; target MariaDB schema alignment and data-risk decisions are required before owner-approved export.)*

---

## 1. Connection Status

| Check | Result |
| :--- | :--- |
| **Connection Source** | Authorized `DATABASE_URL` in local `.env` (PostgreSQL wire protocol, port `5432`, SSL enabled) |
| **Target Host Verification** | Verified Supabase PostgreSQL host (`*.supabase.*`) |
| **PostgreSQL Version** | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` |
| **Database TimeZone** | `UTC` |
| **Transaction Mode** | `transaction_read_only = on` (`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`) |
| **Session Role Capabilities** | `rolsuper = false`, `rolbypassrls = true` |
| **Supabase Auth (`auth.users`)** | Readable; `0` rows (`auth.users` is unused — application auth is custom `public.users`) |

---

## 2. Actual Source Schema Inventory (`public`)

| Object Type | Count | Notes |
| :--- | :---: | :--- |
| **Non-System Schemas** | 8 | `auth`, `extensions`, `graphql`, `graphql_public`, `public`, `realtime`, `storage`, `vault` |
| **Application Tables (`public`)** | 84 | `53` populated tables, `31` empty (`0`-row) tables |
| **Primary Keys** | 84 | One per `public` table |
| **Unique Constraints** | 47 | Enforced across `public` tables |
| **Foreign Key Constraints** | 26 | Enforced across `public` tables |
| **Check Constraints** | 429 | Includes `NOT NULL` and domain checks |
| **Indexes (`pg_indexes`)** | 141 | Across `public` schema |
| **Sequences (`pg_sequences`)** | 80 | `52` initialized (`last_value` non-null), `28` unused (`last_value = NULL`) |
| **Views** | 0 | None in `public` |
| **Functions** | 1 | `public.rls_auto_enable()` |
| **Triggers** | 0 | None in `public` |
| **RLS Enabled Tables** | 84 / 84 | Every `public` table has `rowsecurity = true` |
| **RLS Policies (`pg_policies`)** | 0 | Zero policies defined in `public` |

---

## 3. Row Counts by Table (`public`)

### 3.1 Populated Tables (53 Tables)

| Table | Row Count | Table | Row Count |
| :--- | :---: | :--- | :---: |
| `admin_profiles` | 1 | `hackathon_source_mappings` | 2 |
| `admission_courses` | 10 | `hackathons` | 4 |
| `ai_interactions` | 48 | `hackathons_competitions_cache` | 407 |
| `audit_logs` | 10 | `login_activity_logs` | 9 |
| `branches` | 8 | `notifications` | 2 |
| `cms_items` | 2 | `official_announcements` | 55 |
| `college_fees` | 23 | `official_documents` | 6 |
| `college_rankings` | 23 | `opportunities` | 359 |
| `college_reviews` | 8 | `opportunity_expiry_audit_logs` | 86 |
| `colleges` | 15 | `participating_institutions` | 11 |
| `counselling_authorities` | 33 | `pending_registrations` | 3 |
| `counselling_cutoffs` | 12 | `permissions` | 5 |
| `counselling_notifications` | 4 | `predictions` | 2 |
| `counselling_processes` | 5 | `provider_sync_state` | 3 |
| `counselling_schedules` | 4 | `role_permissions` | 9 |
| `counselling_seat_matrices` | 4 | `roles` | 5 |
| `counselling_services` | 9 | `senior_availability` | 252 |
| `coupons` | 4 | `senior_experience_videos` | 14 |
| `cutoff_categories` | 6 | `seniors` | 9 |
| `cutoff_import_logs` | 46 | `source_sync_logs` | 28 |
| `cutoff_records` | 37 | `student_predictions` | 2 |
| `cutoff_rounds` | 21 | `student_profiles` | 2 |
| `data_sources` | 46 | `university_admissions` | 8 |
| `data_verification_queue` | 3 | `user_sessions` | 12 |
| `entrance_exams` | 5 | `users` | 4 |
| `exam_notifications` | 5 | | |
| `exam_schedules` | 4 | | |
| `external_sources` | 4 | | |

### 3.2 Empty Tables (`0` Rows — 31 Tables)

`chat_conversations`, `chat_messages`, `choice_filling_cases`, `choice_filling_colleges`, `choice_filling_recommendations`, `choice_filling_requests`, `counselling_messages`, `counsellor_feedback`, `documents`, `email_verification_tokens`, `exam_results_information`, `live_sessions`, `mentor_profiles`, `mentor_reviews`, `notification_preferences`, `otp_verifications`, `password_reset_tokens`, `referrals`, `registration_otp_challenges`, `reporting_assistance_requests`, `saved_colleges`, `saved_hackathons`, `saved_opportunities`, `senior_bookings`, `service_purchases`, `session_feedback`, `slot_bookings`, `subscriptions`, `two_factor_challenges`, `zoom_meetings`.

---

## 4. Original `users` Table Summary (Aggregate Only)

| Metric | Value |
| :--- | :--- |
| **Total Rows (`public.users`)** | `4` |
| **Primary Key (`id`) Range** | `MIN(id) = 1`, `MAX(id) = 6` (existing IDs: `1, 2, 5, 6`; IDs `3, 4` absent) |
| **Distinct Emails** | `4` (`COUNT(DISTINCT email) = 4`, `COUNT(DISTINCT LOWER(email)) = 4`, empty/null = `0`) |
| **Creation Timestamp Window (UTC)** | `2026-12-03T11:04:29.925Z` to `2026-12-08T05:46:24.071Z` |
| **Role Breakdown** | `student`: `2`, `admin`: `1`, `senior`: `1` |
| **Account Status Breakdown** | `active`: `4` |
| **Email Verification (`email_verified`)** | `1` (verified): `4` |
| **Two-Factor (`two_factor_enabled`)** | `0`: `3`, `1`: `1` |

---

## 5. Related Record Counts & Foreign Key Integrity

| Category | Table | Row Count | FK / Integrity Finding |
| :--- | :--- | :---: | :--- |
| **Profiles** | `student_profiles` | `2` | `0` NULL `user_id`, `0` orphaned FKs |
| **Profiles** | `admin_profiles` | `1` | `0` NULL `user_id`, `0` orphaned FKs |
| **Profiles** | `mentor_profiles` | `0` | Empty |
| **Profiles** | `seniors` | `9` | `9` rows have `user_id IS NULL` (seeded directory entries), `0` orphaned FKs |
| **Registrations** | `pending_registrations` | `3` | `2` `student`, `1` `senior` |
| **Registrations** | `registration_otp_challenges` / `otp_verifications` / `email_verification_tokens` | `0` | Empty |
| **Sessions & Security** | `user_sessions` | `12` | `0` NULL `user_id`, `0` orphaned FKs |
| **Sessions & Security** | `login_activity_logs` | `9` | `0` NULL `user_id`, `0` orphaned FKs |
| **Sessions & Security** | `two_factor_challenges` / `password_reset_tokens` | `0` | Empty |
| **Payments & Bookings** | `payments` / `service_purchases` / `senior_bookings` / `slot_bookings` / `subscriptions` | `0` | All `0` rows |
| **Coupons & Referrals** | `coupons` | `4` | Active catalog rows; `referrals`: `0` rows |
| **Audit & AI** | `audit_logs` | `10` | Populated |
| **Audit & AI** | `ai_interactions` / `predictions` / `student_predictions` / `notifications` | `48` / `2` / `2` / `2` | Populated |

---

## 6. Sequence Inventory & Current Values

Out of `80` sequences in `public`, `52` have non-null `last_value` and `28` have `last_value = NULL`. Key user/transactional sequences:

| Sequence | `last_value` | Table Row Count |
| :--- | :---: | :---: |
| `users_id_seq` | `6` | `4` |
| `admin_profiles_id_seq` | `1` | `1` |
| `student_profiles_id_seq` | `2` | `2` |
| `seniors_id_seq` | `9` | `9` |
| `pending_registrations_id_seq` | `3` | `3` |
| `user_sessions_id_seq` | `12` | `12` |
| `login_activity_logs_id_seq` | `9` | `9` |
| `audit_logs_id_seq` | `10` | `10` |
| `coupons_id_seq` | `4` | `4` |
| `ai_interactions_id_seq` | `48` | `48` |
| `senior_availability_id_seq` | `252` | `252` |
| `college_fees_id_seq` / `college_rankings_id_seq` | `1175` / `1175` | `23` / `23` |
| `counselling_authorities_id_seq` | `1749` | `33` |

*Note:* Seeded catalog tables (`college_fees`, `college_rankings`, `counselling_authorities`, `cutoff_categories`, `mentor_reviews`) show higher sequence values than current row counts due to historical delete/re-seed cycles. Any MariaDB `AUTO_INCREMENT` reset after migration must use `GREATEST(MAX(id) + 1, sequence_last_value + 1)` or `MAX(id) + 1` per approved table.

---

## 7. RLS and Permission Findings

- All `84` `public` tables have `rowsecurity = true` and `0` `pg_policies`, alongside `public.rls_auto_enable()`.
- **Impact on Supabase REST (`anon` / `authenticated`):** Requests using `SUPABASE_ANON_KEY` or standard authenticated JWTs are blocked by default-deny RLS on all `84` tables.
- **Impact on Direct PostgreSQL Export (`DATABASE_URL`):** The direct PostgreSQL connection role has `rolbypassrls = true`, so a read-only direct `pg` / `pg_dump` export is **not blocked by RLS**.

---

## 8. Password Hash Compatibility Findings

Aggregate check on `public.users.password_hash` (no hashes inspected or printed):

| Format | Row Count | Length | PHP 8.2 Compatibility (`PasswordService.php`) |
| :--- | :---: | :---: | :--- |
| `scrypt_32hex:128hex` (`<32-hex salt>:<128-hex derivedKey>`) | `3` | `161` chars | **Detected, Not Directly Verifiable:** `PasswordService::isLegacyScrypt()` recognizes this exact legacy Node.js format (`src/services/auth_service.js`) and `AuthController::login()` returns `LEGACY_PASSWORD_RESET_REQUIRED` prompting self-service `/api/auth/forgot-password` -> `/api/auth/reset-password` (re-hashing to `PASSWORD_BCRYPT` cost `12`). |
| `NULL` | `1` | `N/A` | **Cannot Log In with Password:** This row also has `google_id` empty (`with_google_id = 0`). The user must complete password reset (`/api/auth/forgot-password` -> `/api/auth/reset-password`) or admin verification before logging in on PHP 8.2. |
| `bcrypt` (`$2a$`, `$2b$`, `$2y$`) / `argon2` | `0` | — | N/A in current Supabase rows |

**Migration Strategy:** Preserve `users.password_hash` byte-for-byte during any future approved export/import; do not alter or clear existing scrypt hashes. Ensure Brevo email delivery is live before those users trigger password reset.

---

## 9. Schema & Timestamp Comparison vs `02-mariadb-schema.sql`

### 9.1 Table Differences
- **Live Supabase (`public`):** `84` tables.
- **`database-migration-audit/02-mariadb-schema.sql`:** `86` tables.
- **In MariaDB Only (`2` tables):** `coupon_reservations`, `payment_reconciliations` (added for PHP payment/coupon concurrency & reconciliation).
- **In Supabase Only (`0` tables):** All `84` live Supabase tables exist in `02-mariadb-schema.sql`.

### 9.2 Column Differences (`Live Supabase` vs `02-mariadb-schema.sql`)

| Table | Missing in `02-mariadb-schema.sql` (Present in Live Supabase) | Extra in `02-mariadb-schema.sql` (Absent in Live Supabase) |
| :--- | :--- | :--- |
| `users` | `mobile_verified`, `terms_accepted`, `terms_version`, `privacy_version`, `terms_accepted_at` | — |
| `counselling_services` | `usp_points` | — |
| `cutoff_records` | `stream`, `institute_type`, `verified_by` | `institute_id` |
| `college_fees` | — | `college_id` |
| `college_rankings` | — | `college_id`, `updated_at` |
| `counselling_notifications` | — | `exam_code`, `state`, `stream` |
| `counselling_schedules` | — | `exam_code`, `state`, `stream`, `process_code` |
| `counselling_seat_matrices` | — | `exam_code`, `state`, `course_code` |
| `cutoff_import_logs` | — | `created_at` |
| `external_sources` | — | `last_synced_at`, `total_items_discovered`, `total_items_updated`, `config` |
| `hackathons` | — | `problem_statements`, `banner_url`, `thumbnail_url` |
| `payments` | — | `refund_id`, `refund_status` |

*(Note: `users` columns `mobile_verified`, `terms_accepted`, `terms_version`, `privacy_version`, `terms_accepted_at` and `counselling_services.usp_points` originated from `ALTER TABLE` statements in `database/supabase_schema.sql`.)*

### 9.3 Timestamp & UTC Handling
- Live Supabase uses **`155` `timestamp with time zone` (`timestamptz`)** columns and **`15` `date`** columns (`0` `timestamp without time zone` columns), with database `TimeZone = UTC`.
- Any future export to MariaDB `DATETIME` must normalize all `timestamptz` values to UTC (`YYYY-MM-DD HH:MM:SS`) without applying local `+05:30` offsets.

---

## 10. Data Quality Risks

1. **Schema Drift on `users` & `counselling_services`:** Importing `public.users` or `public.counselling_services` into `02-mariadb-schema.sql` without adding the `5` missing `users` columns (and `counselling_services.usp_points`, `cutoff_records` columns) will drop data or fail column-mapped inserts.
2. **Legacy Authentication Readiness:** `3` of `4` users have legacy `scrypt` hashes (`salt:128hex`), and `1` user has `password_hash IS NULL` with no `google_id`. None of the `4` Supabase users currently have a `bcrypt` hash, so all `4` will need password reset via Brevo OTP once migrated unless scrypt verification is added or resets are coordinated.
3. **Deleted/Gapped User IDs:** `users.id` has gaps (`[1, 2, 5, 6]`); primary keys must be preserved during migration so `student_profiles`, `admin_profiles`, `user_sessions`, and `login_activity_logs` FKs remain valid.
4. **Pending Registrations & Active Sessions:** `3` rows exist in `pending_registrations` and `12` in `user_sessions` (`9` in `login_activity_logs`); decide whether to exclude expired sessions/pending registrations or migrate them cleanly.
5. **Separate Legacy SQLite Account:** The `1` non-test-domain account in legacy SQLite remains outside Supabase (`4` users) and must still be reconciled separately before final user cutover.

---

## 11. Export Feasibility & Unresolved Blockers

- **Export Feasibility:** **Technically feasible** via read-only `DATABASE_URL` (`rolbypassrls = true`, zero RLS blocking on direct PostgreSQL export, zero FK orphans in populated user tables).
- **Unresolved Blockers Before Owner-Approved Export:**
  1. Reconcile `02-mariadb-schema.sql` (and MilesWeb MariaDB target tables) with the `5` extra `public.users` columns, `counselling_services.usp_points`, and `cutoff_records` columns.
  2. Decide handling for the `1` `users` row with `password_hash IS NULL` (and confirm live Brevo OTP email delivery on MilesWeb so migrated `scrypt` users can complete self-service password reset).
  3. Decide whether to migrate `pending_registrations` (`3` rows), `user_sessions` (`12` rows), and seeded catalog tables (or only `users` + user-generated tables, since MilesWeb already has `86` schema tables).
  4. Resolve the separate `1` non-test-domain account in the legacy SQLite database.

---

**Final Status:** `DATA EXPORT NOT READY`
