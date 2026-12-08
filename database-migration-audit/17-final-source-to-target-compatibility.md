# Final PostgreSQL to MariaDB Data Migration Compatibility Audit

> **AUDIT SCOPE & SAFETY NOTICE:** This audit compares the verified read-only Supabase PostgreSQL inventory ([16-live-supabase-data-inventory.md](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/16-live-supabase-data-inventory.md)) against the repository MariaDB target schema ([02-mariadb-schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/02-mariadb-schema.sql)), [database/schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database/schema.sql), [database/supabase_schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database/supabase_schema.sql), and `php-app/`. No live database was queried, no data was exported or imported, and no production files or configurations were modified.

**Audit Date (UTC):** 2026-12-08  
**Branch:** `migration-php`

---

## 1. Executive Summary

| Metric | Count / Result |
| :--- | :--- |
| **Source Tables (`public`)** | **84** (`53` populated, `31` empty) |
| **Total Source Rows** | **1,699** |
| **Target MariaDB Tables (`02-mariadb-schema.sql`)** | **86** (`84` mapped + `2` MariaDB-only PHP safety tables: `coupon_reservations`, `payment_reconciliations`) |
| **READY** | **1** (`college_rankings`) |
| **READY WITH TRANSFORMATION** | **49** |
| **EMPTY — VERIFIED** | **31** |
| **BLOCKED** | **3** (`users`, `counselling_services`, `cutoff_records`) |
| **Sufficient As-Is (86-Table MariaDB Schema)?** | **NO** — `3` populated tables (`50` rows) have `9` source columns missing from `02-mariadb-schema.sql` / `database/schema.sql`. |

---

## 2. Critical Compatibility Checks

1. **Password Hash Compatibility (`users`, 4 rows):**
   - `3` users hold legacy Node.js `scrypt` hashes (`<32hex>:<128hex>`, `161` chars); `1` user has `password_hash IS NULL` with `google_id` empty.
   - `PasswordService::verify()` in `php-app/private/services/PasswordService.php` detects `scrypt` via `isLegacyScrypt()` and `AuthController::login()` returns `LEGACY_PASSWORD_RESET_REQUIRED` directing the user to `/api/auth/forgot-password` -> `/api/auth/reset-password` (re-hashing to `PASSWORD_BCRYPT` cost `12`).
   - **Rule:** Preserve `users.password_hash` byte-for-byte during export/import, and ensure live Brevo OTP email delivery is active on MilesWeb before migrated users attempt password reset.
2. **User IDs & Foreign-Key Preservation:**
   - `public.users` contains `4` rows with gapped IDs `[1, 2, 5, 6]` (`users_id_seq = 6`).
   - `student_profiles` (`2`), `admin_profiles` (`1`), `user_sessions` (`12`), and `login_activity_logs` (`9`) reference `users.id`, all with `0` orphaned FKs. Primary keys MUST be inserted explicitly (preserving IDs `1, 2, 5, 6`) with `AUTO_INCREMENT` set to `MAX(id) + 1` (e.g., `7`) after load.
3. **Payment, Purchase & Coupon Reconciliation:**
   - `payments`, `service_purchases`, `senior_bookings`, `slot_bookings`, and `subscriptions` all have `0` rows in Supabase.
   - `coupons` has `4` rows and maps cleanly; MariaDB adds `coupon_reservations`, `payment_reconciliations`, `payments.refund_id`, and `payments.refund_status`.
4. **Opportunity & Hackathon Expiry Rules:**
   - `opportunities` (`359`), `hackathons` (`4`), `hackathons_competitions_cache` (`407`), and `opportunity_expiry_audit_logs` (`86`) all map cleanly provided `TIMESTAMPTZ` values are converted to **UTC** `DATETIME` (`YYYY-MM-DD HH:MM:SS`) so PHP's `gmdate()` +48h expiry cleanup behaves identically.
5. **Senior Availability & Profile Relationships:**
   - `seniors` (`9` rows, all `user_id IS NULL`), `senior_availability` (`252` rows, FK -> `seniors.id`), and `senior_experience_videos` (`14` rows) map cleanly. `seniors` must load before `senior_availability`.
6. **Counselling, College Data & Audit Logs:**
   - `counselling_services` (`9` rows) is **BLOCKED** due to missing `usp_points` in MariaDB DDL.
   - `cutoff_records` (`37` rows) is **BLOCKED** due to missing `stream`, `institute_type`, `verified_by` in MariaDB DDL.
   - `audit_logs` (`10`), `login_activity_logs` (`9`), `cutoff_import_logs` (`46`), `source_sync_logs` (`28`), `opportunity_expiry_audit_logs` (`86`) map with UTC timestamp conversion.
7. **Timestamp, JSON, TEXT -> VARCHAR & Numeric Conversions:**
   - **Timestamps:** `155` `timestamp with time zone` + `15` `date` columns in Supabase -> export in explicit UTC (`AT TIME ZONE 'UTC'`) to MariaDB `DATETIME` / `DATE`, with `SET time_zone = '+00:00'`.
   - **TEXT -> VARCHAR:** `205` PostgreSQL `TEXT` columns map to bounded `VARCHAR(n)` in MariaDB (`VARCHAR(120..500)`). Run `SELECT MAX(CHAR_LENGTH(col))` per populated column before import to prevent silent truncation.
   - **JSON / Booleans:** PostgreSQL `json`/`jsonb` and JSON-encoded `TEXT` fields map to MariaDB `TEXT`/`LONGTEXT`; PostgreSQL `BOOLEAN` / `INTEGER` flags map to `TINYINT(1)` / `INT`.
8. **External File & Document Storage:**
   - `documents` (`0` rows): PHP stores uploads under `php-app/private/storage/documents` (not present locally, `0` DB rows to migrate).
   - `official_documents` (`6` rows): stores external `original_document_url` references.
   - `senior_experience_videos` (`14` rows): stores `video_url`, `thumbnail_url`, and `video_filename`. **UNVERIFIED:** Whether any of the `14` rows rely on local/Supabase Storage `video_filename` rather than external `video_url` cannot be verified without inspecting row values; verify file/URL reachability during approved export.
9. **PHP Application Read Compatibility:**
   - Once the `9` missing columns on `users`, `counselling_services`, and `cutoff_records` are added to MariaDB, `php-app/` can read all migrated records without changing business logic (note: `AdmissionsController` / `PredictorController` / `AdminController` should be smoke-tested against the imported rows).

---

## 3. Migration Ordering & Dependency Layers

1. **Layer 0 (Independent Parent & Reference Tables):** `roles`, `permissions`, `users` *(after schema fix)*, `entrance_exams`, `seniors`, `counselling_services` *(after schema fix)*, `hackathons`, `opportunities`, `colleges`, `branches`, `admission_courses`, `counselling_authorities`, `coupons`, `data_sources`, `external_sources`, `cms_items`, `official_announcements`, `official_documents`, `college_fees`, `college_rankings`, `college_reviews`, `counselling_cutoffs`, `counselling_notifications`, `counselling_processes`, `counselling_schedules`, `counselling_seat_matrices`, `cutoff_categories`, `cutoff_records` *(after schema fix)*, `cutoff_rounds`, `participating_institutions`, `university_admissions`, `hackathon_source_mappings`, `hackathons_competitions_cache`, `provider_sync_state`, `pending_registrations`, `predictions`, `student_predictions`, `ai_interactions`, `notifications`, `audit_logs`, `cutoff_import_logs`, `source_sync_logs`, `opportunity_expiry_audit_logs`, `data_verification_queue`, `senior_experience_videos`.
2. **Layer 1 (FK-Dependent Child Tables):** `role_permissions`, `admin_profiles`, `student_profiles`, `user_sessions`, `login_activity_logs`, `exam_schedules`, `exam_notifications`, `senior_availability` (plus empty FK tables: `mentor_profiles`, `email_verification_tokens`, `password_reset_tokens`, `registration_otp_challenges`, `two_factor_challenges`, `chat_conversations`, `exam_results_information`, `saved_hackathons`, `saved_opportunities`, `senior_bookings`, `service_purchases`, `session_feedback`, `choice_filling_requests`).
3. **Layer 2 & 3 (Grandchild / Great-Grandchild Empty Tables):** `chat_messages`, `counselling_messages`, `choice_filling_cases`, `choice_filling_recommendations`, `choice_filling_colleges`, `mentor_reviews`, `zoom_meetings`.

---

## 4. Complete 84-Table Compatibility Matrix

| Source Table | Source Rows | Target Table | Data Category | Column Compatibility | Relationship Compatibility | Required Transformation | Migration Priority | Risk | Verification Method | Final Status |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `admin_profiles` | 1 | `admin_profiles` | Application Data | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (4); Sync AUTO_INCREMENT | P1 (Child / FK-Dependent) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `admission_courses` | 10 | `admission_courses` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P1 (Core Reference) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `ai_interactions` | 48 | `ai_interactions` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); JSON/JSONB->TEXT (1); Sync AUTO_INCREMENT | P2 (History / Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `audit_logs` | 10 | `audit_logs` | Audit / Logs | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P2 (History / Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `branches` | 8 | `branches` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P1 (Core Reference) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `chat_conversations` | 0 | `chat_conversations` | Application Data | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (3) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `chat_messages` | 0 | `chat_messages` | Application Data | Compatible | FK -> chat_conversations (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); JSON/JSONB->TEXT (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `choice_filling_cases` | 0 | `choice_filling_cases` | Application Data | Compatible | FK -> service_purchases (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (7) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `choice_filling_colleges` | 0 | `choice_filling_colleges` | Application Data | Compatible | FK -> choice_filling_recommendations (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `choice_filling_recommendations` | 0 | `choice_filling_recommendations` | Application Data | Compatible | FK -> choice_filling_cases (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `choice_filling_requests` | 0 | `choice_filling_requests` | Application Data | Compatible | Parent of counselling_messages | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (5) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `cms_items` | 2 | `cms_items` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `college_fees` | 23 | `college_fees` | Reference / Catalog | Compatible (+MariaDB cols: college_id) | Standalone | UTC TIMESTAMPTZ->DATETIME (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `college_rankings` | 23 | `college_rankings` | Reference / Catalog | Compatible (+MariaDB cols: college_id, updated_at) | Standalone | Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY** |
| `college_reviews` | 8 | `college_reviews` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `colleges` | 15 | `colleges` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P1 (Core Reference) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_authorities` | 33 | `counselling_authorities` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (5); Sync AUTO_INCREMENT | P1 (Core Reference) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_cutoffs` | 12 | `counselling_cutoffs` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (4); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_messages` | 0 | `counselling_messages` | Application Data | Compatible | FK -> choice_filling_requests (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `counselling_notifications` | 4 | `counselling_notifications` | Application Data | Compatible (+MariaDB cols: exam_code, state, stream) | Standalone | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_processes` | 5 | `counselling_processes` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_schedules` | 4 | `counselling_schedules` | Reference / Catalog | Compatible (+MariaDB cols: exam_code, state, stream, process_code) | Standalone | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_seat_matrices` | 4 | `counselling_seat_matrices` | Reference / Catalog | Compatible (+MariaDB cols: exam_code, state, course_code) | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `counselling_services` | 9 | `counselling_services` | Application Data | MISSING IN MARIADB: usp_points | Parent of service_purchases | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P0 (Parent / Core) | MEDIUM | Row count + MAX(id) + UTC/length spot check | **BLOCKED** |
| `counsellor_feedback` | 0 | `counsellor_feedback` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `coupons` | 4 | `coupons` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P1 (Core Reference) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `cutoff_categories` | 6 | `cutoff_categories` | Reference / Catalog | Compatible | Standalone | TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `cutoff_import_logs` | 46 | `cutoff_import_logs` | Audit / Logs | Compatible (+MariaDB cols: created_at) | Standalone | UTC TIMESTAMPTZ->DATETIME (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `cutoff_records` | 37 | `cutoff_records` | Reference / Catalog | MISSING IN MARIADB: stream, institute_type, verified_by | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (14); Sync AUTO_INCREMENT | P1 (Core Reference) | MEDIUM | Row count + MAX(id) + UTC/length spot check | **BLOCKED** |
| `cutoff_rounds` | 21 | `cutoff_rounds` | Reference / Catalog | Compatible | Standalone | TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `data_sources` | 46 | `data_sources` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `data_verification_queue` | 3 | `data_verification_queue` | Temporary State | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `documents` | 0 | `documents` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `email_verification_tokens` | 0 | `email_verification_tokens` | Security / Auth | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `entrance_exams` | 5 | `entrance_exams` | Reference / Catalog | Compatible | Parent of exam_notifications, exam_results_information, exam_schedules | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `exam_notifications` | 5 | `exam_notifications` | Reference / Catalog | Compatible | FK -> entrance_exams (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P1 (Child / FK-Dependent) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `exam_results_information` | 0 | `exam_results_information` | Reference / Catalog | Compatible | FK -> entrance_exams (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); JSON/JSONB->TEXT (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `exam_schedules` | 4 | `exam_schedules` | Reference / Catalog | Compatible | FK -> entrance_exams (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P1 (Child / FK-Dependent) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `external_sources` | 4 | `external_sources` | Reference / Catalog | Compatible (+MariaDB cols: last_synced_at, total_items_discovered, total_items_updated, config) | Standalone | UTC TIMESTAMPTZ->DATETIME (4); TEXT->VARCHAR (7); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `hackathon_source_mappings` | 2 | `hackathon_source_mappings` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `hackathons` | 4 | `hackathons` | Application Data | Compatible (+MariaDB cols: problem_statements, banner_url, thumbnail_url) | Parent of saved_hackathons | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (10); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `hackathons_competitions_cache` | 407 | `hackathons_competitions_cache` | Cache / Computed | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (7); TEXT->VARCHAR (2); JSON/JSONB->TEXT (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `live_sessions` | 0 | `live_sessions` | Application Data | Compatible | Standalone | TEXT->VARCHAR (2) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `login_activity_logs` | 9 | `login_activity_logs` | Audit / Logs | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P2 (History / Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `mentor_profiles` | 0 | `mentor_profiles` | Application Data | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (3) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `mentor_reviews` | 0 | `mentor_reviews` | Application Data | Compatible | FK -> seniors, senior_bookings (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `notification_preferences` | 0 | `notification_preferences` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `notifications` | 2 | `notifications` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P2 (History / Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `official_announcements` | 55 | `official_announcements` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (3); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `official_documents` | 6 | `official_documents` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `opportunities` | 359 | `opportunities` | Application Data | Compatible | Parent of saved_opportunities | UTC TIMESTAMPTZ->DATETIME (11); TEXT->VARCHAR (7); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `opportunity_expiry_audit_logs` | 86 | `opportunity_expiry_audit_logs` | Audit / Logs | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `otp_verifications` | 0 | `otp_verifications` | Security / Auth | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (2) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `participating_institutions` | 11 | `participating_institutions` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `password_reset_tokens` | 0 | `password_reset_tokens` | Security / Auth | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `payments` | 0 | `payments` | Application Data | Compatible (+MariaDB cols: refund_id, refund_status) | Standalone | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (5) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `pending_registrations` | 3 | `pending_registrations` | Temporary State | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (6); TEXT->VARCHAR (3); JSON/JSONB->TEXT (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | MEDIUM | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `permissions` | 5 | `permissions` | Reference / Catalog | Compatible | Standalone | TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `predictions` | 2 | `predictions` | Cache / Computed | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `provider_sync_state` | 3 | `provider_sync_state` | Cache / Computed | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (7); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `referrals` | 0 | `referrals` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (2) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `registration_otp_challenges` | 0 | `registration_otp_challenges` | Security / Auth | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (4); TEXT->VARCHAR (5) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `reporting_assistance_requests` | 0 | `reporting_assistance_requests` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (3) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `role_permissions` | 9 | `role_permissions` | Reference / Catalog | Compatible | Standalone | TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `roles` | 5 | `roles` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `saved_colleges` | 0 | `saved_colleges` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `saved_hackathons` | 0 | `saved_hackathons` | Application Data | Compatible | FK -> hackathons (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `saved_opportunities` | 0 | `saved_opportunities` | Application Data | Compatible | FK -> opportunities (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `senior_availability` | 252 | `senior_availability` | Application Data | Compatible | FK -> seniors (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); Sync AUTO_INCREMENT | P1 (Child / FK-Dependent) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `senior_bookings` | 0 | `senior_bookings` | Application Data | Compatible | FK -> seniors (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (4) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `senior_experience_videos` | 14 | `senior_experience_videos` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (6); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | MEDIUM | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `seniors` | 9 | `seniors` | Application Data | Compatible | Parent of mentor_reviews, senior_availability, senior_bookings, session_feedback | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (4); Sync AUTO_INCREMENT | P0 (Parent / Core) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `service_purchases` | 0 | `service_purchases` | Application Data | Compatible | FK -> counselling_services (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (5) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `session_feedback` | 0 | `session_feedback` | Application Data | Compatible | FK -> seniors (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `slot_bookings` | 0 | `slot_bookings` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `source_sync_logs` | 28 | `source_sync_logs` | Audit / Logs | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `student_predictions` | 2 | `student_predictions` | Cache / Computed | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `student_profiles` | 2 | `student_profiles` | Application Data | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (7); Sync AUTO_INCREMENT | P1 (Child / FK-Dependent) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `subscriptions` | 0 | `subscriptions` | Application Data | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (3) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `two_factor_challenges` | 0 | `two_factor_challenges` | Security / Auth | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (2) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |
| `university_admissions` | 8 | `university_admissions` | Reference / Catalog | Compatible | Standalone | UTC TIMESTAMPTZ->DATETIME (2); TEXT->VARCHAR (6); JSON/JSONB->TEXT (2); Sync AUTO_INCREMENT | P3 (Cache / Sync Logs) | LOW | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `user_sessions` | 12 | `user_sessions` | Security / Auth | Compatible | FK -> users (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (3); TEXT->VARCHAR (1); Sync AUTO_INCREMENT | P1 (Child / FK-Dependent) | MEDIUM | Row count + MAX(id) + UTC/length spot check | **READY WITH TRANSFORMATION** |
| `users` | 4 | `users` | Application Data | MISSING IN MARIADB: mobile_verified, terms_accepted, terms_version, privacy_version, terms_accepted_at | Parent of admin_profiles, chat_conversations, email_verification_tokens, mentor_profiles, password_reset_tokens, registration_otp_challenges, student_profiles, two_factor_challenges, user_sessions | UTC TIMESTAMPTZ->DATETIME (7); TEXT->VARCHAR (8); Preserve scrypt hashes + NULL pw flag + IDs [1,2,5,6]; Sync AUTO_INCREMENT | P0 (Parent / Core) | HIGH | Row count + MAX(id) + UTC/length spot check | **BLOCKED** |
| `zoom_meetings` | 0 | `zoom_meetings` | Application Data | Compatible | FK -> senior_bookings (preserve parent IDs) | UTC TIMESTAMPTZ->DATETIME (1); TEXT->VARCHAR (1) | P4 (Empty Schema) | LOW | Confirm target table exists & 0-row parity | **EMPTY — VERIFIED** |

---

## 5. Issues That Must Be Fixed Before Actual Data Migration

1. **Add `9` Missing Columns to Target MariaDB Schema (`database/schema.sql`, `02-mariadb-schema.sql`, and MilesWeb):**
   - `users`: `mobile_verified TINYINT(1) DEFAULT 0`, `terms_accepted TINYINT(1) DEFAULT 0`, `terms_version VARCHAR(100) NULL`, `privacy_version VARCHAR(100) NULL`, `terms_accepted_at DATETIME NULL`.
   - `counselling_services`: `usp_points TEXT NULL`.
   - `cutoff_records`: `stream VARCHAR(120) NULL`, `institute_type VARCHAR(120) NULL`, `verified_by VARCHAR(255) NULL`.
2. **Pre-Import `TEXT -> VARCHAR(n)` Length Audit:** Run `MAX(CHAR_LENGTH(col))` across the `205` `TEXT -> VARCHAR` mappings during approved export; widen any non-unique target `VARCHAR` if any source value exceeds its bound.
3. **Handle `users` Authentication Readiness:** Decide whether the `1` user with `password_hash IS NULL` should receive a password-reset invite, and verify live Brevo OTP email delivery on MilesWeb so the `3` `scrypt` users can complete self-service password reset.
4. **Verify `senior_experience_videos` Media Storage:** Confirm whether all `14` rows use reachable external `video_url` values or reference local/Supabase files via `video_filename`.
5. **Decide Scope for Transient & Legacy SQLite Data:** Confirm whether to migrate `pending_registrations` (`3`) and `user_sessions` (`12`) or exclude stale transient state, and reconcile the separate `1` non-test-domain account from legacy SQLite.
