# Database

## Engines Supported

- **PostgreSQL / Supabase (Production):** Enabled automatically when `DATABASE_URL` is set in `.env` (`src/db/postgres.js`). Schema is defined in `database/supabase_schema.sql`.
- **SQLite 3 (Local Development):** Used automatically when `DATABASE_URL` is empty (`SQLITE_PATH`, defaulting to `./mycollegio.db`). Schema initialization runs on boot in `src/db/sqlite.js`.

## Schema Overview

`src/db/sqlite.js` defines **84 tables** and **58 indexes** across six functional groups:

- **Authentication & RBAC:** `users`, `user_sessions`, `pending_registrations`, `registration_otp_challenges`, `otp_verifications`, `email_verification_tokens`, `password_reset_tokens`, `two_factor_challenges`, `roles`, `permissions`, `role_permissions`, `login_activity_logs`, `audit_logs`
- **Profiles:** `student_profiles`, `mentor_profiles`, `admin_profiles`
- **Predictor & Admissions:** `colleges`, `branches`, `counselling_authorities`, `cutoff_records`, `cutoff_categories`, `cutoff_rounds`, `cutoff_import_logs`, `student_predictions`, `saved_colleges`, `official_announcements`, `counselling_schedules`, `counselling_notifications`, `counselling_seat_matrices`
- **Mentorship & Counselling Services:** `seniors`, `senior_availability`, `senior_bookings`, `zoom_meetings`, `mentor_reviews`, `senior_experience_videos`, `counselling_services`, `service_purchases`, `choice_filling_cases`, `choice_filling_requests`, `reporting_assistance_requests`
- **Opportunities & Sync:** `opportunities`, `saved_opportunities`, `hackathons`, `saved_hackathons`, `hackathons_competitions_cache`, `provider_sync_state`, `source_sync_logs`, `opportunity_expiry_audit_logs`
- **Payments, Documents & AI:** `payments`, `coupons`, `subscriptions`, `referrals`, `documents`, `notifications`, `notification_preferences`, `ai_interactions`, `chat_conversations`, `chat_messages`, `cms_items`

## Backups & Restoration

- **PostgreSQL / Supabase:** Use `pg_dump` or Supabase automated daily backups.
- **Local SQLite:** Back up `mycollegio.db` while the server is idle or via SQLite `.backup`. Do not commit `.db` files to Git (excluded by `.gitignore`).
