# Database Schema Overview

MyCollegio defines ~80 tables in `supabase_schema.sql` (PostgreSQL) and `src/db/sqlite.js` (SQLite/PostgreSQL DDL).

## Core Table Groups
- **Auth & RBAC:** `users`, `user_sessions`, `pending_registrations`, `registration_otp_challenges`, `roles`, `permissions`, `role_permissions`, `login_activity_logs`, `audit_logs`.
- **Admissions & Predictor:** `colleges`, `branches`, `cutoff_records`, `entrance_exams`, `counselling_authorities`, `counselling_schedules`, `official_announcements`, `student_predictions`, `saved_colleges`.
- **Mentorship & Videos:** `seniors`, `senior_bookings`, `zoom_meetings`, `mentor_reviews`, `senior_experience_videos`, `counselling_services`, `service_purchases`, `choice_filling_cases`.
- **Opportunities & Sync:** `opportunities`, `saved_opportunities`, `hackathons_competitions_cache`, `provider_sync_state`, `source_sync_logs`, `external_sources`, `opportunity_expiry_audit_logs`.
- **Storage, AI & Frozen Payments:** `documents`, `ai_interactions`, `chat_conversations`, `chat_messages`, `payments` *(frozen)*, `coupons` *(frozen)*, `subscriptions` *(frozen)*.

## Production Engine
- **Staging / Production:** Supabase PostgreSQL via `DATABASE_URL` (fail-fast enforced in `NODE_ENV=staging` / `production`).
- **Local Dev / Tests:** Lazy-loaded SQLite 3 (`mycollegio.db` or isolated `test_*.db`).
