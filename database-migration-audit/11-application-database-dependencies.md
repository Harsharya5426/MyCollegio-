# PHP Application Database Dependencies

| Feature | PostgreSQL Tables | MariaDB Tables | Status | Missing Work |
| :--- | :--- | :--- | :---: | :--- |
| Users, Auth & OTP | users, pending_registrations, registration_otp_challenges, email_verification_tokens, password_reset_tokens, user_sessions, two_factor_challenges, login_activity_logs | Same (8 tables) | READY | None |
| Profiles & Mentors | student_profiles, mentor_profiles, admin_profiles, seniors, senior_availability | Same (5 tables) | READY | None |
| Predictors & Cutoffs | predictions, colleges, cutoff_records, saved_colleges, counselling_authorities | Same (5 tables) | READY | None |
| Admissions & CMS | entrance_exams, university_admissions, counselling_processes, counselling_schedules, counselling_notifications, counselling_cutoffs, official_documents, cms_items | Same (8 tables) | READY | None |
| Counselling & Bookings | senior_bookings, zoom_meetings, session_feedback, mentor_reviews, choice_filling_cases, choice_filling_recommendations, choice_filling_requests, counselling_messages, counsellor_feedback, reporting_assistance_requests | Same (10 tables) | READY | None |
| Payments, Coupons & Refunds | payments, coupons, referrals, counselling_services, service_purchases | Same + coupon_reservations, payment_reconciliations (7 tables) | READY | None |
| Opportunities & Announcements | opportunities, hackathons, saved_opportunities, official_announcements, opportunity_expiry_audit_logs | Same (5 tables) | READY | None |
| AI, Vault, Admin & Sync | chat_conversations, chat_messages, ai_interactions, ai_feedback, documents, notifications, external_sources, source_sync_logs, data_verification_queue, audit_logs | Same (10 tables) | READY | None |
