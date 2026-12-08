# Timestamp & Timezone Audit (PostgreSQL -> MariaDB)

- **Total Temporal Columns Audited:** **156** (`TIMESTAMP WITH TIME ZONE` and `DATE` across 84 PostgreSQL tables, plus PHP-added `coupon_reservations.expires_at` / `payment_reconciliations` columns).
- **Critical Timezone Finding:**
  - PostgreSQL (`supabase_schema.sql`) defines timestamp columns as `TIMESTAMP WITH TIME ZONE` (`TIMESTAMPTZ`), which stores exact UTC instants.
  - MariaDB (`schema.sql`) defines corresponding columns as `DATETIME` (timezone-naive wall-clock storage).
- **Migration Strategy (Lossless UTC Instant Preservation):**
  1. Export PostgreSQL `TIMESTAMPTZ` values explicitly in UTC using `TO_CHAR(col AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`.
  2. Set MariaDB connection/session timezone to UTC (`SET time_zone = '+00:00'`) during import and runtime so `CURRENT_TIMESTAMP` matches PHP's `gmdate('Y-m-d H:i:s')`.
  3. All expiration logic in PHP (`user_sessions.expires_at`, `pending_registrations.otp_expires_at`, `coupon_reservations.expires_at`, `opportunities.registration_deadline` +48h cron cleanup) already computes UTC timestamps via `gmdate('Y-m-d H:i:s', ...)`.

## Sample Audited Temporal Columns (First 60 of 156)

| Column | PG Type | PG Default | MariaDB Type | MariaDB Default |
| :--- | :--- | :--- | :--- | :--- |
| `predictions.timestamp` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `slot_bookings.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `users.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `otp_verifications.expires_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `otp_verifications.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `user_sessions.expires_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `user_sessions.last_activity_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `user_sessions.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `student_profiles.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `student_profiles.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `mentor_profiles.reviewed_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `mentor_profiles.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `mentor_profiles.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `admin_profiles.last_2fa_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `admin_profiles.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `admin_profiles.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `roles.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `email_verification_tokens.expires_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `email_verification_tokens.consumed_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `email_verification_tokens.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `password_reset_tokens.expires_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `password_reset_tokens.used_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `password_reset_tokens.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `two_factor_challenges.expires_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `two_factor_challenges.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `login_activity_logs.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `counselling_authorities.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `colleges.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `branches.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `cutoff_records.verified_date` | `DATE` | `(CURRENT_DATE)` | `DATE` | `(DATE('now'))` |
| `cutoff_records.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `data_sources.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `student_predictions.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `saved_colleges.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `seniors.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `senior_availability.available_date` | `DATE` | `NULL` | `DATE` | `NULL` |
| `senior_availability.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `senior_bookings.session_date` | `DATE` | `NULL` | `DATE` | `NULL` |
| `senior_bookings.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `senior_bookings.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `zoom_meetings.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `session_feedback.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `counsellor_feedback.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `mentor_reviews.session_date` | `DATE` | `NULL` | `DATE` | `NULL` |
| `mentor_reviews.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `counselling_services.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `counselling_services.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `service_purchases.completed_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
| `service_purchases.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `service_purchases.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `choice_filling_cases.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `choice_filling_cases.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `choice_filling_recommendations.submitted_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `choice_filling_colleges.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `choice_filling_requests.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `choice_filling_requests.updated_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `counselling_messages.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `college_reviews.created_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `subscriptions.started_at` | `TIMESTAMP WITH TIME ZONE` | `CURRENT_TIMESTAMP` | `DATETIME` | `CURRENT_TIMESTAMP` |
| `subscriptions.expires_at` | `TIMESTAMP WITH TIME ZONE` | `NULL` | `DATETIME` | `NULL` |
