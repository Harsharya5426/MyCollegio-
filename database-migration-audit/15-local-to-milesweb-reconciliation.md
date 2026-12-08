# Local MariaDB to MilesWeb Data Reconciliation Report (Read-Only)

- **Branch:** `migration-php`
- **Source Database:** Isolated Local Test MariaDB (`10.4.32-MariaDB`, `127.0.0.1:3307`, schema `mycollegio_test` — synthetic/test data only)
- **Target Database:** Dedicated MyCollegio MariaDB database on MilesWeb (**NOT CONNECTED / NOT PROVISIONED**)
- **Connection Verification Status:**
  - **Source (Local MariaDB):** **CONNECTED (Read-Only Queries Executed)**
  - **Target (MilesWeb MariaDB):** **UNVERIFIED — No remote MilesWeb database connection is authorized/configured in this environment, and no dedicated MyCollegio production database has been created/imported yet.**
- **Reconciliation Recommendation:** **`UNVERIFIED`**

---

## 1. `users` Aggregate Audit (Local Source — Zero PII / Zero Hashes)

| Metric | Local MariaDB Value | MilesWeb Target Value | Status |
| :--- | :---: | :---: | :---: |
| **Total Users** | 115 | UNVERIFIED | UNVERIFIED |
| **Distinct Lowercase Emails** | 115 | UNVERIFIED | UNVERIFIED |
| **Min `created_at`** | `2026-12-08 05:56:47` | UNVERIFIED | UNVERIFIED |
| **Max `created_at`** | `2026-12-08 11:22:23` | UNVERIFIED | UNVERIFIED |
| **Bcrypt `$2y$` Count** | 115 | UNVERIFIED | UNVERIFIED |
| **Bcrypt `$2b$` Count** | 0 | UNVERIFIED | UNVERIFIED |
| **Bcrypt `$2a$` Count** | 0 | UNVERIFIED | UNVERIFIED |
| **Legacy Node Scrypt (`salt:derivedHash`) Count** | 0 | UNVERIFIED | UNVERIFIED |
| **Empty / NULL Hash Count** | 0 | UNVERIFIED | UNVERIFIED |

**Local Role Distribution:**
- `student`: 64
- `counsellor`: 15
- `super_admin`: 15
- `senior`: 15
- `admin`: 6

**Local Status Distribution:**
- `active`: 107
- `deleted`: 8

---

## 2. Table-by-Table Row Count & Primary-Key Reconciliation (86 Tables)

| Table | Local Rows | Local Min PK | Local Max PK | Local Dup PKs | Target Rows | Target Min/Max PK | Match Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `admin_profiles` | 15 | 1 | 15 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `admission_courses` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `ai_interactions` | 59 | 1 | 59 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `audit_logs` | 414 | 1 | 414 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `branches` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `chat_conversations` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `chat_messages` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `choice_filling_cases` | 8 | 11 | 19 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `choice_filling_colleges` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `choice_filling_recommendations` | 8 | 1 | 8 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `choice_filling_requests` | 9 | 1 | 9 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `cms_items` | 11 | 1 | 11 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `colleges` | 1 | 1 | 1 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `college_fees` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `college_rankings` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `college_reviews` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_authorities` | 6 | 1 | 6 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_cutoffs` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_messages` | 7 | 2 | 8 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_notifications` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_processes` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_schedules` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_seat_matrices` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counselling_services` | 1 | 1 | 1 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `counsellor_feedback` | 7 | 1 | 7 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `coupons` | 26 | 1 | 71 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `coupon_reservations` | 16 | 1 | 56 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `cutoff_categories` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `cutoff_import_logs` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `cutoff_records` | 7 | 2 | 14 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `cutoff_rounds` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `data_sources` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `data_verification_queue` | 1 | 1 | 1 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `documents` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `email_verification_tokens` | 8 | 1 | 8 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `entrance_exams` | 1 | 1 | 1 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `exam_notifications` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `exam_results_information` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `exam_schedules` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `external_sources` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `hackathons` | 8 | 2 | 16 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `hackathons_competitions_cache` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `hackathon_source_mappings` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `live_sessions` | 1 | 1 | 1 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `login_activity_logs` | 118 | 1 | 118 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `mentor_profiles` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `mentor_reviews` | 8 | 1 | 8 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `notifications` | 15 | 1 | 15 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `notification_preferences` | 8 | 11 | 19 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `official_announcements` | 17 | 1 | 17 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `official_documents` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `opportunities` | 15 | audit_opp_100df29f | audit_opp_ec763bbd | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `opportunity_expiry_audit_logs` | 4 | 4 | 15 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `otp_verifications` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `participating_institutions` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `password_reset_tokens` | 15 | 4 | 29 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `payments` | 35 | 4 | 134 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `payment_reconciliations` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `pending_registrations` | 53 | 1 | 54 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `permissions` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `predictions` | 11 | 1 | 11 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `provider_sync_state` | 3 | apish | unstop_public | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `referrals` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `registration_otp_challenges` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `reporting_assistance_requests` | 7 | 1 | 7 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `roles` | 7 | 1 | 7 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `role_permissions` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `saved_colleges` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `saved_hackathons` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `saved_opportunities` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `seniors` | 25 | 1 | 36 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `senior_availability` | 8 | 1 | 8 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `senior_bookings` | 9 | 11 | 20 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `senior_experience_videos` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `service_purchases` | 10 | 1 | 10 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `session_feedback` | 9 | 1 | 9 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `slot_bookings` | 9 | 1 | 9 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `source_sync_logs` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `student_predictions` | 39 | 1 | 39 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `student_profiles` | 15 | 1 | 15 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `subscriptions` | 8 | 1 | 8 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `two_factor_challenges` | 11 | 1 | 11 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `university_admissions` | 1 | 1 | 1 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `users` | 115 | 11 | 172 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `user_sessions` | 144 | 11 | 201 | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |
| `zoom_meetings` | 0 | — | — | 0 | UNVERIFIED | UNVERIFIED | UNVERIFIED |

---

## 3. Foreign Key Orphan Audit (28 Foreign Keys)

| Constraint | Child -> Parent | Local Orphans | Target Orphans |
| :--- | :--- | :---: | :---: |
| `admin_profiles_ibfk_1` | `admin_profiles.user_id` -> `users.id` | 0 | UNVERIFIED |
| `chat_conversations_ibfk_1` | `chat_conversations.user_id` -> `users.id` | 0 | UNVERIFIED |
| `chat_messages_ibfk_1` | `chat_messages.conversation_id` -> `chat_conversations.id` | 0 | UNVERIFIED |
| `choice_filling_cases_ibfk_1` | `choice_filling_cases.purchase_id` -> `service_purchases.id` | 0 | UNVERIFIED |
| `choice_filling_colleges_ibfk_1` | `choice_filling_colleges.recommendation_id` -> `choice_filling_recommendations.id` | 0 | UNVERIFIED |
| `choice_filling_recommendations_ibfk_1` | `choice_filling_recommendations.case_id` -> `choice_filling_cases.id` | 0 | UNVERIFIED |
| `college_fees_ibfk_1` | `college_fees.college_id` -> `colleges.id` | 0 | UNVERIFIED |
| `college_rankings_ibfk_1` | `college_rankings.college_id` -> `colleges.id` | 0 | UNVERIFIED |
| `counselling_messages_ibfk_1` | `counselling_messages.request_id` -> `choice_filling_requests.id` | 0 | UNVERIFIED |
| `email_verification_tokens_ibfk_1` | `email_verification_tokens.user_id` -> `users.id` | 0 | UNVERIFIED |
| `exam_notifications_ibfk_1` | `exam_notifications.exam_code` -> `entrance_exams.exam_code` | 0 | UNVERIFIED |
| `exam_results_information_ibfk_1` | `exam_results_information.exam_code` -> `entrance_exams.exam_code` | 0 | UNVERIFIED |
| `exam_schedules_ibfk_1` | `exam_schedules.exam_code` -> `entrance_exams.exam_code` | 0 | UNVERIFIED |
| `mentor_profiles_ibfk_1` | `mentor_profiles.user_id` -> `users.id` | 0 | UNVERIFIED |
| `mentor_reviews_ibfk_1` | `mentor_reviews.senior_id` -> `seniors.id` | 0 | UNVERIFIED |
| `mentor_reviews_ibfk_2` | `mentor_reviews.session_id` -> `senior_bookings.id` | 0 | UNVERIFIED |
| `password_reset_tokens_ibfk_1` | `password_reset_tokens.user_id` -> `users.id` | 0 | UNVERIFIED |
| `registration_otp_challenges_ibfk_1` | `registration_otp_challenges.user_id` -> `users.id` | 0 | UNVERIFIED |
| `saved_hackathons_ibfk_1` | `saved_hackathons.hackathon_id` -> `hackathons.id` | 0 | UNVERIFIED |
| `saved_opportunities_ibfk_1` | `saved_opportunities.opportunity_id` -> `opportunities.id` | 0 | UNVERIFIED |
| `senior_availability_ibfk_1` | `senior_availability.senior_id` -> `seniors.id` | 0 | UNVERIFIED |
| `senior_bookings_ibfk_1` | `senior_bookings.senior_id` -> `seniors.id` | 0 | UNVERIFIED |
| `service_purchases_ibfk_1` | `service_purchases.service_id` -> `counselling_services.id` | 0 | UNVERIFIED |
| `session_feedback_ibfk_1` | `session_feedback.senior_id` -> `seniors.id` | 0 | UNVERIFIED |
| `student_profiles_ibfk_1` | `student_profiles.user_id` -> `users.id` | 0 | UNVERIFIED |
| `two_factor_challenges_ibfk_1` | `two_factor_challenges.user_id` -> `users.id` | 0 | UNVERIFIED |
| `user_sessions_ibfk_1` | `user_sessions.user_id` -> `users.id` | 0 | UNVERIFIED |
| `zoom_meetings_ibfk_1` | `zoom_meetings.booking_id` -> `senior_bookings.id` | 0 | UNVERIFIED |

---

## 4. Read-Only SQL Queries to Run in MilesWeb phpMyAdmin (Once Dedicated DB is Provisioned)

> Run these strictly inside your **dedicated MyCollegio database** in MilesWeb phpMyAdmin (never against any of the 8 pre-existing databases).

```sql
-- 1. Table row counts & AUTO_INCREMENT check
SELECT TABLE_NAME, TABLE_ROWS, AUTO_INCREMENT
FROM information_schema.tables
WHERE table_schema = DATABASE()
ORDER BY TABLE_NAME;

-- 2. Users aggregate health & hash distribution (zero hashes/PII printed)
SELECT
    COUNT(*) AS total_users,
    COUNT(DISTINCT LOWER(email)) AS distinct_emails,
    MIN(created_at) AS min_created_at,
    MAX(created_at) AS max_created_at,
    SUM(CASE WHEN password_hash LIKE '$2y$%' THEN 1 ELSE 0 END) AS bcrypt_2y,
    SUM(CASE WHEN password_hash LIKE '$2b$%' THEN 1 ELSE 0 END) AS bcrypt_2b,
    SUM(CASE WHEN password_hash LIKE '$2a$%' THEN 1 ELSE 0 END) AS bcrypt_2a,
    SUM(CASE WHEN password_hash REGEXP '^[0-9a-fA-F]{32,}:[0-9a-fA-F]{128}$' THEN 1 ELSE 0 END) AS node_scrypt,
    SUM(CASE WHEN password_hash IS NULL OR password_hash = '' THEN 1 ELSE 0 END) AS empty_hash
FROM users;

-- 3. Role & status breakdown
SELECT role, status, COUNT(*) AS cnt FROM users GROUP BY role, status ORDER BY cnt DESC;

-- 4. Duplicate email check
SELECT LOWER(email) AS normalized_email, COUNT(*) AS cnt
FROM users
GROUP BY LOWER(email)
HAVING cnt > 1;
```
