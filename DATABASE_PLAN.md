# MyCollegio — Database Plan

## 1. Current Database Architecture
- **Total Tables:** ~80 tables defined in `src/db/sqlite.js` and `supabase_schema.sql`, covering:
  - Auth & RBAC (`users`, `user_sessions`, `pending_registrations`, `registration_otp_challenges`, `roles`, `permissions`, `role_permissions`, `login_activity_logs`, `audit_logs`)
  - Admissions & Predictor (`colleges`, `branches`, `cutoff_records`, `counselling_authorities`, `student_predictions`, `saved_colleges`, `official_announcements`, `counselling_schedules`)
  - Mentorship & Videos (`seniors`, `senior_bookings`, `zoom_meetings`, `mentor_reviews`, `senior_experience_videos`, `counselling_services`, `service_purchases`, `choice_filling_cases`)
  - Opportunities (`opportunities`, `saved_opportunities`, `hackathons_competitions_cache`, `provider_sync_state`, `opportunity_expiry_audit_logs`)
  - Payments, Docs & AI (`payments`, `coupons`, `subscriptions`, `documents`, `ai_interactions`, `chat_conversations`, `chat_messages`)
- **Current Engines:**
  - PostgreSQL (`pg`) via `DATABASE_URL` (Supabase configured in local `.env`)
  - SQLite 3 (`sqlite3`) local fallback

## 2. MilesWeb Hosting Considerations
- **Existing Databases:** 8 databases already exist in the MilesWeb account — **none** may be modified or deleted.
- **Engine Gap:** MilesWeb Premium shared hosting provides **MySQL / MariaDB**, whereas MyCollegio's SQL queries and `supabase_schema.sql` target **PostgreSQL / SQLite**.
- **Recommended Path:** Keep **Supabase PostgreSQL** as the primary production database (already active and schema-aligned) OR, only if you approve a full backend/DB migration to PHP + MySQL, generate MySQL/MariaDB `database/schema.sql`, `database/migrations/`, and `database/seed/`.
