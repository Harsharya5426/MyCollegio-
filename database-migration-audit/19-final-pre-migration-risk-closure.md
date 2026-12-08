# Final Pre-Migration Risk Closure Audit

> **AUDIT & SAFETY NOTICE:** This audit was produced strictly from repository files, the previously captured read-only schema/aggregate metadata, and isolated local MariaDB tests. No live Supabase connection was made, no production data or \`.env\` was accessed, no MilesWeb or WordPress configuration was changed, no real emails were sent, and nothing was committed or pushed.

**Date (UTC):** 2026-12-08  
**Branch:** \`migration-php\`

---

## 1. Verification of the 9 Added Target Columns

Evidence verified directly against PostgreSQL source metadata (\`database/supabase_schema.sql\` lines \`1180-1184\`, \`1255-1257\`, \`1283\` and read-only \`information_schema.columns\`) and updated MariaDB DDL ([database/schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database/schema.sql) and [02-mariadb-schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/02-mariadb-schema.sql)):

| Table | Column | PostgreSQL Source Type | PG Nullability & Default | MariaDB Target Type | MariaDB Nullability & Default | Preserves Source Semantics? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| \`users\` | \`mobile_verified\` | \`integer\` (\`int4\`) | \`NULL DEFAULT 0\` | \`INT\` | \`NULL DEFAULT 0\` | **Yes** (exact integer flag & default preserved) |
| \`users\` | \`terms_accepted\` | \`integer\` (\`int4\`) | \`NULL DEFAULT 0\` | \`INT\` | \`NULL DEFAULT 0\` | **Yes** (exact integer flag & default preserved) |
| \`users\` | \`terms_version\` | \`text\` | \`NULL DEFAULT NULL\` | \`TEXT\` | \`NULL\` | **Yes** (lossless \`TEXT\`, nullable) |
| \`users\` | \`privacy_version\` | \`text\` | \`NULL DEFAULT NULL\` | \`TEXT\` | \`NULL\` | **Yes** (lossless \`TEXT\`, nullable) |
| \`users\` | \`terms_accepted_at\` | \`timestamp with time zone\` | \`NULL DEFAULT NULL\` | \`DATETIME\` | \`NULL DEFAULT NULL\` | **Yes** (lossless UTC instant when exported via \`AT TIME ZONE 'UTC'\`) |
| \`counselling_services\` | \`usp_points\` | \`text\` | \`NULL DEFAULT NULL\` | \`TEXT\` | \`NULL\` | **Yes** (lossless \`TEXT\`, nullable) |
| \`cutoff_records\` | \`stream\` | \`text\` | \`NULL DEFAULT NULL\` | \`TEXT\` | \`NULL\` | **Yes** (lossless \`TEXT\`, nullable) |
| \`cutoff_records\` | \`institute_type\` | \`text\` | \`NULL DEFAULT NULL\` | \`TEXT\` | \`NULL\` | **Yes** (lossless \`TEXT\`, nullable) |
| \`cutoff_records\` | \`verified_by\` | \`text\` | \`NULL DEFAULT NULL\` | \`TEXT\` | \`NULL\` | **Yes** (lossless \`TEXT\`, nullable) |

---

## 2. Authentication Safety Verification

- **Original Node.js \`scrypt\` Format ([auth_service.js](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/src/services/auth_service.js)):** \`crypto.randomBytes(16).toString('hex')\` (32-hex salt) + \`:\` + \`crypto.scryptSync(password, salt, 64).toString('hex')\` (128-hex derived key, \`161\` chars total). \`3\` of \`4\` Supabase users have this format.
- **PHP Legacy \`scrypt\` Detection & Reset ([PasswordService.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/services/PasswordService.php), [AuthController.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/controllers/AuthController.php)):**
  - \`PasswordService::isLegacyScrypt()\` detects \`salt:128hex\` without false positives; \`AuthController::login()\` returns HTTP \`403\` with \`code: 'LEGACY_SCRYPT_RESET_REQUIRED'\`.
  - \`forgotPassword()\` enforces a \`60s\` cooldown (\`429\`), generates a 6-digit OTP (\`random_int(100000, 999999)\`), stores only \`AuthMiddleware::hashToken($rawOtp)\` in \`password_reset_tokens\` with a 30-minute UTC expiry (\`time() + 1800\`), sends via \`OtpDeliveryService::sendEmailOtp(..., 'Password Reset')\`, and omits \`resetToken\` from JSON responses when \`isProd()\` is true.
  - \`resetPassword()\` validates password strength, checks \`used_at IS NULL\` and UTC expiry, atomically consumes the single-use token (\`changes === 1\`), hashes with \`PASSWORD_BCRYPT\` cost \`12\`, resets \`failed_login_attempts = 0, locked_until = NULL\`, and revokes all prior \`user_sessions\`.
- **\`NULL password_hash\` Account (\`1\` of \`4\` Supabase users):**
  - \`AuthController::login()\` passes \`''\` to \`PasswordService::verify()\`, returns \`401 Invalid email or password.\`, and **does** increment \`failed_login_attempts\` — setting \`locked_until\` for 15 minutes after 5 consecutive failed password attempts.
  - Because \`forgotPassword()\` does not block on \`locked_until\`, and \`resetPassword()\` clears \`failed_login_attempts = 0\` and \`locked_until = NULL\`, the user can still recover via self-service OTP reset without exposing credentials or bypassing verification (requires live Brevo OTP on MilesWeb).

---

## 3. Complete \`TEXT\`-to-\`VARCHAR\` Safety Table (All 205 Conversions)

No source maximum lengths were fabricated; all \`205\` columns remain **UNVERIFIED** for maximum character length until an authorized read-only source export runs \`SELECT MAX(CHAR_LENGTH(col))\` on live Supabase rows.

| # | Source Column (PostgreSQL \`TEXT\`) | Target Column (MariaDB) | Target Length | PK / Unique? | Source Rows | Max Source Length Verified? |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| 1 | `admin_profiles.username` | `admin_profiles.username` | `VARCHAR(255)` | Yes | 1 | **UNVERIFIED** |
| 2 | `admin_profiles.email` | `admin_profiles.email` | `VARCHAR(255)` | Yes | 1 | **UNVERIFIED** |
| 3 | `admin_profiles.department` | `admin_profiles.department` | `VARCHAR(500)` | No | 1 | **UNVERIFIED** |
| 4 | `admin_profiles.two_factor_method` | `admin_profiles.two_factor_method` | `VARCHAR(500)` | No | 1 | **UNVERIFIED** |
| 5 | `admission_courses.course_code` | `admission_courses.course_code` | `VARCHAR(255)` | Yes | 10 | **UNVERIFIED** |
| 6 | `audit_logs.outcome` | `audit_logs.outcome` | `VARCHAR(500)` | No | 10 | **UNVERIFIED** |
| 7 | `branches.degree` | `branches.degree` | `VARCHAR(500)` | No | 8 | **UNVERIFIED** |
| 8 | `chat_conversations.session_key` | `chat_conversations.session_key` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 9 | `chat_conversations.title` | `chat_conversations.title` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 10 | `chat_conversations.domain` | `chat_conversations.domain` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 11 | `choice_filling_cases.exam` | `choice_filling_cases.exam` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 12 | `choice_filling_cases.category` | `choice_filling_cases.category` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 13 | `choice_filling_cases.gender` | `choice_filling_cases.gender` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 14 | `choice_filling_cases.counselling_authority` | `choice_filling_cases.counselling_authority` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 15 | `choice_filling_cases.college_type_pref` | `choice_filling_cases.college_type_pref` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 16 | `choice_filling_cases.status` | `choice_filling_cases.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 17 | `choice_filling_cases.assigned_counsellor_name` | `choice_filling_cases.assigned_counsellor_name` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 18 | `choice_filling_requests.exam` | `choice_filling_requests.exam` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 19 | `choice_filling_requests.category` | `choice_filling_requests.category` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 20 | `choice_filling_requests.college_type_pref` | `choice_filling_requests.college_type_pref` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 21 | `choice_filling_requests.status` | `choice_filling_requests.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 22 | `choice_filling_requests.assigned_counsellor` | `choice_filling_requests.assigned_counsellor` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 23 | `cms_items.slug` | `cms_items.slug` | `VARCHAR(255)` | Yes | 2 | **UNVERIFIED** |
| 24 | `cms_items.status` | `cms_items.status` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 25 | `college_reviews.poster_url` | `college_reviews.poster_url` | `VARCHAR(500)` | No | 8 | **UNVERIFIED** |
| 26 | `colleges.college_type` | `colleges.college_type` | `VARCHAR(500)` | No | 15 | **UNVERIFIED** |
| 27 | `counselling_authorities.code` | `counselling_authorities.code` | `VARCHAR(255)` | Yes | 33 | **UNVERIFIED** |
| 28 | `counselling_authorities.state` | `counselling_authorities.state` | `VARCHAR(500)` | No | 33 | **UNVERIFIED** |
| 29 | `counselling_authorities.stream` | `counselling_authorities.stream` | `VARCHAR(500)` | No | 33 | **UNVERIFIED** |
| 30 | `counselling_authorities.level` | `counselling_authorities.level` | `VARCHAR(500)` | No | 33 | **UNVERIFIED** |
| 31 | `counselling_authorities.quota_scope` | `counselling_authorities.quota_scope` | `VARCHAR(500)` | No | 33 | **UNVERIFIED** |
| 32 | `counselling_cutoffs.authority_code` | `counselling_cutoffs.authority_code` | `VARCHAR(120)` | No | 12 | **UNVERIFIED** |
| 33 | `counselling_cutoffs.quota` | `counselling_cutoffs.quota` | `VARCHAR(120)` | No | 12 | **UNVERIFIED** |
| 34 | `counselling_cutoffs.category` | `counselling_cutoffs.category` | `VARCHAR(120)` | No | 12 | **UNVERIFIED** |
| 35 | `counselling_cutoffs.seat_pool` | `counselling_cutoffs.seat_pool` | `VARCHAR(500)` | No | 12 | **UNVERIFIED** |
| 36 | `counselling_notifications.authority_code` | `counselling_notifications.authority_code` | `VARCHAR(120)` | No | 4 | **UNVERIFIED** |
| 37 | `counselling_notifications.category` | `counselling_notifications.category` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 38 | `counselling_notifications.verification_status` | `counselling_notifications.verification_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 39 | `counselling_processes.authority_code` | `counselling_processes.authority_code` | `VARCHAR(120)` | No | 5 | **UNVERIFIED** |
| 40 | `counselling_processes.process_code` | `counselling_processes.process_code` | `VARCHAR(255)` | Yes | 5 | **UNVERIFIED** |
| 41 | `counselling_processes.stream` | `counselling_processes.stream` | `VARCHAR(120)` | No | 5 | **UNVERIFIED** |
| 42 | `counselling_schedules.verification_status` | `counselling_schedules.verification_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 43 | `counselling_seat_matrices.category` | `counselling_seat_matrices.category` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 44 | `counselling_seat_matrices.quota` | `counselling_seat_matrices.quota` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 45 | `counselling_seat_matrices.verification_status` | `counselling_seat_matrices.verification_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 46 | `counselling_services.service_code` | `counselling_services.service_code` | `VARCHAR(255)` | Yes | 9 | **UNVERIFIED** |
| 47 | `counselling_services.assigned_expert_type` | `counselling_services.assigned_expert_type` | `VARCHAR(500)` | No | 9 | **UNVERIFIED** |
| 48 | `coupons.code` | `coupons.code` | `VARCHAR(255)` | Yes | 4 | **UNVERIFIED** |
| 49 | `coupons.discount_type` | `coupons.discount_type` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 50 | `coupons.applicable_item_type` | `coupons.applicable_item_type` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 51 | `cutoff_categories.code` | `cutoff_categories.code` | `VARCHAR(255)` | Yes | 6 | **UNVERIFIED** |
| 52 | `cutoff_records.authority_code` | `cutoff_records.authority_code` | `VARCHAR(120)` | No | 37 | **UNVERIFIED** |
| 53 | `cutoff_records.college_name` | `cutoff_records.college_name` | `VARCHAR(120)` | No | 37 | **UNVERIFIED** |
| 54 | `cutoff_records.branch_code` | `cutoff_records.branch_code` | `VARCHAR(120)` | No | 37 | **UNVERIFIED** |
| 55 | `cutoff_records.category` | `cutoff_records.category` | `VARCHAR(120)` | No | 37 | **UNVERIFIED** |
| 56 | `cutoff_records.gender_pool` | `cutoff_records.gender_pool` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 57 | `cutoff_records.quota` | `cutoff_records.quota` | `VARCHAR(120)` | No | 37 | **UNVERIFIED** |
| 58 | `cutoff_records.round_name` | `cutoff_records.round_name` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 59 | `cutoff_records.seat_type` | `cutoff_records.seat_type` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 60 | `cutoff_records.status` | `cutoff_records.status` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 61 | `cutoff_records.exam_code` | `cutoff_records.exam_code` | `VARCHAR(120)` | No | 37 | **UNVERIFIED** |
| 62 | `cutoff_records.exam_type` | `cutoff_records.exam_type` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 63 | `cutoff_records.degree_type` | `cutoff_records.degree_type` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 64 | `cutoff_records.source_url` | `cutoff_records.source_url` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 65 | `cutoff_records.confidence_level` | `cutoff_records.confidence_level` | `VARCHAR(500)` | No | 37 | **UNVERIFIED** |
| 66 | `cutoff_rounds.authority_code` | `cutoff_rounds.authority_code` | `VARCHAR(255)` | No | 21 | **UNVERIFIED** |
| 67 | `data_sources.status` | `data_sources.status` | `VARCHAR(500)` | No | 46 | **UNVERIFIED** |
| 68 | `data_sources.uploaded_by` | `data_sources.uploaded_by` | `VARCHAR(500)` | No | 46 | **UNVERIFIED** |
| 69 | `data_verification_queue.entity_type` | `data_verification_queue.entity_type` | `VARCHAR(120)` | No | 3 | **UNVERIFIED** |
| 70 | `data_verification_queue.status` | `data_verification_queue.status` | `VARCHAR(120)` | No | 3 | **UNVERIFIED** |
| 71 | `documents.student_email` | `documents.student_email` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 72 | `documents.status` | `documents.status` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 73 | `email_verification_tokens.token_hash` | `email_verification_tokens.token_hash` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 74 | `entrance_exams.exam_code` | `entrance_exams.exam_code` | `VARCHAR(120)` | Yes | 5 | **UNVERIFIED** |
| 75 | `entrance_exams.category` | `entrance_exams.category` | `VARCHAR(120)` | No | 5 | **UNVERIFIED** |
| 76 | `entrance_exams.level` | `entrance_exams.level` | `VARCHAR(120)` | No | 5 | **UNVERIFIED** |
| 77 | `exam_notifications.exam_code` | `exam_notifications.exam_code` | `VARCHAR(120)` | No | 5 | **UNVERIFIED** |
| 78 | `exam_notifications.category` | `exam_notifications.category` | `VARCHAR(500)` | No | 5 | **UNVERIFIED** |
| 79 | `exam_results_information.exam_code` | `exam_results_information.exam_code` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 80 | `exam_schedules.exam_code` | `exam_schedules.exam_code` | `VARCHAR(120)` | No | 4 | **UNVERIFIED** |
| 81 | `exam_schedules.session_name` | `exam_schedules.session_name` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 82 | `external_sources.source_key` | `external_sources.source_key` | `VARCHAR(255)` | Yes | 4 | **UNVERIFIED** |
| 83 | `external_sources.auth_type` | `external_sources.auth_type` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 84 | `external_sources.sync_status` | `external_sources.sync_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 85 | `external_sources.health_status` | `external_sources.health_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 86 | `external_sources.module` | `external_sources.module` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 87 | `external_sources.integration_type` | `external_sources.integration_type` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 88 | `external_sources.last_sync_status` | `external_sources.last_sync_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 89 | `hackathon_source_mappings.source_key` | `hackathon_source_mappings.source_key` | `VARCHAR(255)` | No | 2 | **UNVERIFIED** |
| 90 | `hackathon_source_mappings.external_id` | `hackathon_source_mappings.external_id` | `VARCHAR(255)` | No | 2 | **UNVERIFIED** |
| 91 | `hackathons.eligibility` | `hackathons.eligibility` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 92 | `hackathons.participation_type` | `hackathons.participation_type` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 93 | `hackathons.mode` | `hackathons.mode` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 94 | `hackathons.location` | `hackathons.location` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 95 | `hackathons.prize_money` | `hackathons.prize_money` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 96 | `hackathons.status` | `hackathons.status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 97 | `hackathons.source_type` | `hackathons.source_type` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 98 | `hackathons.verification_status` | `hackathons.verification_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 99 | `hackathons.registration_fee` | `hackathons.registration_fee` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 100 | `hackathons.source_key` | `hackathons.source_key` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 101 | `hackathons_competitions_cache.id` | `hackathons_competitions_cache.id` | `VARCHAR(255)` | Yes | 407 | **UNVERIFIED** |
| 102 | `hackathons_competitions_cache.original_api_record_id` | `hackathons_competitions_cache.original_api_record_id` | `VARCHAR(255)` | No | 407 | **UNVERIFIED** |
| 103 | `live_sessions.price` | `live_sessions.price` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 104 | `live_sessions.platform` | `live_sessions.platform` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 105 | `login_activity_logs.identifier` | `login_activity_logs.identifier` | `VARCHAR(120)` | No | 9 | **UNVERIFIED** |
| 106 | `mentor_profiles.email` | `mentor_profiles.email` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 107 | `mentor_profiles.employee_mentor_id` | `mentor_profiles.employee_mentor_id` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 108 | `mentor_profiles.approval_status` | `mentor_profiles.approval_status` | `VARCHAR(255)` | No | 0 | **UNVERIFIED** |
| 109 | `mentor_reviews.moderation_status` | `mentor_reviews.moderation_status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 110 | `notification_preferences.user_email` | `notification_preferences.user_email` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 111 | `notifications.user_email` | `notifications.user_email` | `VARCHAR(120)` | No | 2 | **UNVERIFIED** |
| 112 | `notifications.channel` | `notifications.channel` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 113 | `notifications.delivery_status` | `notifications.delivery_status` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 114 | `official_documents.entity_type` | `official_documents.entity_type` | `VARCHAR(120)` | No | 6 | **UNVERIFIED** |
| 115 | `official_documents.entity_code` | `official_documents.entity_code` | `VARCHAR(120)` | No | 6 | **UNVERIFIED** |
| 116 | `opportunities.id` | `opportunities.id` | `VARCHAR(255)` | Yes | 359 | **UNVERIFIED** |
| 117 | `opportunities.source_platform` | `opportunities.source_platform` | `VARCHAR(255)` | No | 359 | **UNVERIFIED** |
| 118 | `opportunities.opportunity_type` | `opportunities.opportunity_type` | `VARCHAR(120)` | No | 359 | **UNVERIFIED** |
| 119 | `opportunities.registration_status` | `opportunities.registration_status` | `VARCHAR(255)` | No | 359 | **UNVERIFIED** |
| 120 | `opportunities.participation_fee` | `opportunities.participation_fee` | `VARCHAR(500)` | No | 359 | **UNVERIFIED** |
| 121 | `opportunities.mode` | `opportunities.mode` | `VARCHAR(255)` | No | 359 | **UNVERIFIED** |
| 122 | `opportunities.category` | `opportunities.category` | `VARCHAR(120)` | No | 359 | **UNVERIFIED** |
| 123 | `opportunity_expiry_audit_logs.record_id` | `opportunity_expiry_audit_logs.record_id` | `VARCHAR(120)` | No | 86 | **UNVERIFIED** |
| 124 | `opportunity_expiry_audit_logs.source_table` | `opportunity_expiry_audit_logs.source_table` | `VARCHAR(120)` | No | 86 | **UNVERIFIED** |
| 125 | `opportunity_expiry_audit_logs.reason` | `opportunity_expiry_audit_logs.reason` | `VARCHAR(500)` | No | 86 | **UNVERIFIED** |
| 126 | `participating_institutions.authority_code` | `participating_institutions.authority_code` | `VARCHAR(120)` | No | 11 | **UNVERIFIED** |
| 127 | `participating_institutions.institution_type` | `participating_institutions.institution_type` | `VARCHAR(120)` | No | 11 | **UNVERIFIED** |
| 128 | `participating_institutions.state` | `participating_institutions.state` | `VARCHAR(120)` | No | 11 | **UNVERIFIED** |
| 129 | `password_reset_tokens.token_hash` | `password_reset_tokens.token_hash` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 130 | `payments.order_id` | `payments.order_id` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 131 | `payments.idempotency_key` | `payments.idempotency_key` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 132 | `payments.gateway` | `payments.gateway` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 133 | `payments.currency` | `payments.currency` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 134 | `payments.status` | `payments.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 135 | `pending_registrations.email` | `pending_registrations.email` | `VARCHAR(120)` | No | 3 | **UNVERIFIED** |
| 136 | `pending_registrations.verification_token_hash` | `pending_registrations.verification_token_hash` | `VARCHAR(255)` | Yes | 3 | **UNVERIFIED** |
| 137 | `pending_registrations.email_delivery_status` | `pending_registrations.email_delivery_status` | `VARCHAR(500)` | No | 3 | **UNVERIFIED** |
| 138 | `permissions.code` | `permissions.code` | `VARCHAR(255)` | Yes | 5 | **UNVERIFIED** |
| 139 | `referrals.referee_email` | `referrals.referee_email` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 140 | `referrals.status` | `referrals.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 141 | `registration_otp_challenges.email` | `registration_otp_challenges.email` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 142 | `registration_otp_challenges.phone` | `registration_otp_challenges.phone` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 143 | `registration_otp_challenges.purpose` | `registration_otp_challenges.purpose` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 144 | `registration_otp_challenges.email_delivery_status` | `registration_otp_challenges.email_delivery_status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 145 | `registration_otp_challenges.sms_delivery_status` | `registration_otp_challenges.sms_delivery_status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 146 | `reporting_assistance_requests.counselling_round` | `reporting_assistance_requests.counselling_round` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 147 | `reporting_assistance_requests.assigned_senior_name` | `reporting_assistance_requests.assigned_senior_name` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 148 | `reporting_assistance_requests.status` | `reporting_assistance_requests.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 149 | `role_permissions.role_code` | `role_permissions.role_code` | `VARCHAR(100)` | No | 9 | **UNVERIFIED** |
| 150 | `role_permissions.permission_code` | `role_permissions.permission_code` | `VARCHAR(150)` | No | 9 | **UNVERIFIED** |
| 151 | `roles.code` | `roles.code` | `VARCHAR(255)` | Yes | 5 | **UNVERIFIED** |
| 152 | `saved_opportunities.student_email` | `saved_opportunities.student_email` | `VARCHAR(255)` | No | 0 | **UNVERIFIED** |
| 153 | `saved_opportunities.opportunity_id` | `saved_opportunities.opportunity_id` | `VARCHAR(255)` | No | 0 | **UNVERIFIED** |
| 154 | `senior_bookings.booking_code` | `senior_bookings.booking_code` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 155 | `senior_bookings.session_time` | `senior_bookings.session_time` | `VARCHAR(120)` | No | 0 | **UNVERIFIED** |
| 156 | `senior_bookings.payment_status` | `senior_bookings.payment_status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 157 | `senior_bookings.status` | `senior_bookings.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 158 | `senior_experience_videos.college_name` | `senior_experience_videos.college_name` | `VARCHAR(255)` | No | 14 | **UNVERIFIED** |
| 159 | `senior_experience_videos.senior_avatar` | `senior_experience_videos.senior_avatar` | `VARCHAR(500)` | No | 14 | **UNVERIFIED** |
| 160 | `senior_experience_videos.category` | `senior_experience_videos.category` | `VARCHAR(255)` | No | 14 | **UNVERIFIED** |
| 161 | `senior_experience_videos.thumbnail_url` | `senior_experience_videos.thumbnail_url` | `VARCHAR(500)` | No | 14 | **UNVERIFIED** |
| 162 | `senior_experience_videos.duration` | `senior_experience_videos.duration` | `VARCHAR(500)` | No | 14 | **UNVERIFIED** |
| 163 | `senior_experience_videos.status` | `senior_experience_videos.status` | `VARCHAR(255)` | No | 14 | **UNVERIFIED** |
| 164 | `seniors.email` | `seniors.email` | `VARCHAR(255)` | Yes | 9 | **UNVERIFIED** |
| 165 | `seniors.languages` | `seniors.languages` | `VARCHAR(500)` | No | 9 | **UNVERIFIED** |
| 166 | `seniors.avatar_url` | `seniors.avatar_url` | `VARCHAR(500)` | No | 9 | **UNVERIFIED** |
| 167 | `seniors.status` | `seniors.status` | `VARCHAR(500)` | No | 9 | **UNVERIFIED** |
| 168 | `service_purchases.order_id` | `service_purchases.order_id` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 169 | `service_purchases.student_email` | `service_purchases.student_email` | `VARCHAR(255)` | No | 0 | **UNVERIFIED** |
| 170 | `service_purchases.currency` | `service_purchases.currency` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 171 | `service_purchases.payment_status` | `service_purchases.payment_status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 172 | `service_purchases.order_status` | `service_purchases.order_status` | `VARCHAR(255)` | No | 0 | **UNVERIFIED** |
| 173 | `session_feedback.moderation_status` | `session_feedback.moderation_status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 174 | `source_sync_logs.source_key` | `source_sync_logs.source_key` | `VARCHAR(120)` | No | 28 | **UNVERIFIED** |
| 175 | `source_sync_logs.triggered_by` | `source_sync_logs.triggered_by` | `VARCHAR(500)` | No | 28 | **UNVERIFIED** |
| 176 | `student_predictions.gender` | `student_predictions.gender` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 177 | `student_predictions.quota` | `student_predictions.quota` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 178 | `student_profiles.student_id` | `student_profiles.student_id` | `VARCHAR(255)` | Yes | 2 | **UNVERIFIED** |
| 179 | `student_profiles.email` | `student_profiles.email` | `VARCHAR(255)` | Yes | 2 | **UNVERIFIED** |
| 180 | `student_profiles.dream_college` | `student_profiles.dream_college` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 181 | `student_profiles.college_university` | `student_profiles.college_university` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 182 | `student_profiles.department` | `student_profiles.department` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 183 | `student_profiles.course_degree` | `student_profiles.course_degree` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 184 | `student_profiles.year_of_study` | `student_profiles.year_of_study` | `VARCHAR(500)` | No | 2 | **UNVERIFIED** |
| 185 | `subscriptions.student_email` | `subscriptions.student_email` | `VARCHAR(255)` | Yes | 0 | **UNVERIFIED** |
| 186 | `subscriptions.plan_name` | `subscriptions.plan_name` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 187 | `subscriptions.status` | `subscriptions.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 188 | `two_factor_challenges.challenge_id` | `two_factor_challenges.challenge_id` | `VARCHAR(120)` | Yes | 0 | **UNVERIFIED** |
| 189 | `two_factor_challenges.method` | `two_factor_challenges.method` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |
| 190 | `university_admissions.university_code` | `university_admissions.university_code` | `VARCHAR(255)` | Yes | 8 | **UNVERIFIED** |
| 191 | `university_admissions.state` | `university_admissions.state` | `VARCHAR(120)` | No | 8 | **UNVERIFIED** |
| 192 | `university_admissions.university_type` | `university_admissions.university_type` | `VARCHAR(120)` | No | 8 | **UNVERIFIED** |
| 193 | `university_admissions.cuet_mode` | `university_admissions.cuet_mode` | `VARCHAR(500)` | No | 8 | **UNVERIFIED** |
| 194 | `university_admissions.merit_list_status` | `university_admissions.merit_list_status` | `VARCHAR(500)` | No | 8 | **UNVERIFIED** |
| 195 | `university_admissions.counselling_mode` | `university_admissions.counselling_mode` | `VARCHAR(500)` | No | 8 | **UNVERIFIED** |
| 196 | `user_sessions.token_jti` | `user_sessions.token_jti` | `VARCHAR(120)` | Yes | 12 | **UNVERIFIED** |
| 197 | `users.email` | `users.email` | `VARCHAR(255)` | Yes | 4 | **UNVERIFIED** |
| 198 | `users.phone` | `users.phone` | `VARCHAR(255)` | Yes | 4 | **UNVERIFIED** |
| 199 | `users.google_id` | `users.google_id` | `VARCHAR(255)` | Yes | 4 | **UNVERIFIED** |
| 200 | `users.role` | `users.role` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 201 | `users.category` | `users.category` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 202 | `users.referral_code` | `users.referral_code` | `VARCHAR(255)` | Yes | 4 | **UNVERIFIED** |
| 203 | `users.status` | `users.status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 204 | `users.approval_status` | `users.approval_status` | `VARCHAR(500)` | No | 4 | **UNVERIFIED** |
| 205 | `zoom_meetings.status` | `zoom_meetings.status` | `VARCHAR(500)` | No | 0 | **UNVERIFIED** |

---

## 4. Senior Video Assets (\`senior_experience_videos\`, 14 Rows)

- **Schema & Controller Inspection:** \`senior_experience_videos\` defines \`video_url\`, \`thumbnail_url\`, and \`video_filename\`. [SecondaryController.php](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/php-app/private/controllers/SecondaryController.php) queries \`video_url\` and \`thumbnail_url\` and never reads \`video_filename\` from local disk. Neither \`public/uploads\` nor \`php-app/private/storage\` exists locally.
- **Status:** Whether all \`14\` Supabase rows use reachable external \`video_url\` / \`thumbnail_url\` values (rather than local or Supabase Storage \`video_filename\` paths) is **UNVERIFIED** until an authorized export inspects those columns.

---

## 5. Migration Integrity Verification

- **Parent-Before-Child Order:** Verified in [17-final-source-to-target-compatibility.md](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/17-final-source-to-target-compatibility.md) (Layer 0 -> Layer 1 -> Layer 2/3).
- **Explicit PK Preservation & \`AUTO_INCREMENT\` Sync:** Verified valid dynamic SQL procedure \`sync_all_auto_increment()\` in [12-migration-plan.md](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/12-migration-plan.md) (no invalid inline \`AUTO_INCREMENT = (MAX(id) + 1)\` exists), and verified \`gapNextId: 7\` after \`id = 6\` + \`ALTER TABLE users AUTO_INCREMENT = 7\` on isolated \`10.4.32-MariaDB\`.
- **FK Integrity, UTC & JSON:** \`28\` FKs enforced in MariaDB; \`155\` \`TIMESTAMPTZ\` columns must be exported via \`AT TIME ZONE 'UTC'\` with \`SET time_zone = '+00:00'\`; JSON columns validated post-import via \`JSON_VALID()\`.
- **Idempotency, Rollback & Reconciliation:** Pre-flight check must verify target tables are empty (or use staging/idempotent \`INSERT IGNORE\` for seed data only), wrap per-table loads in transactions, retain Supabase intact/read-only for instant rollback, and reconcile \`COUNT(*)\`, \`MIN(id)\`, and \`MAX(id)\` across all \`84\` tables after import.

---

## 6. Summary: Verified Fixes, Blockers, Tests & Go/No-Go

### Verified Fixes
- All \`9\` missing columns added to [schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database/schema.sql) and [02-mariadb-schema.sql](file:///d:/ACADEMICS/KHATARNAK/collegio.Portal/database-migration-audit/02-mariadb-schema.sql) (\`0\` missing tables, \`0\` missing columns across all \`84\` source tables).
- Clean DDL load on isolated \`10.4.32-MariaDB\`: \`86\` tables, \`28\` FKs, \`210\` index entries, \`82\` \`AUTO_INCREMENT\` columns, \`gapNextId: 7\`.
- \`C:\\xampp\\php\\php.exe tests\\php\\mariadb_integration_test.php\`: **\`Completed: 11/11 MariaDB integration test suites passed on 10.4.32-MariaDB.\`**
- \`C:\\xampp\\php\\php.exe tests\\php\\run_tests.php\`: **\`Completed: 23/23 PHP 8.2 migration test suites passed.\`**
- Secret scan: **\`0\` findings**.

### Remaining Blockers & Unverified Items
1. **MilesWeb DDL Sync:** The \`9\` added columns are in the repo only and not yet applied to MilesWeb MariaDB.
2. **Live Brevo OTP Delivery:** Unverified on MilesWeb (required for the \`3\` \`scrypt\` users and \`1\` \`NULL\`-password user to reset passwords).
3. **\`205\` \`TEXT\`-to-\`VARCHAR\` Max Lengths:** **UNVERIFIED** on live Supabase rows.
4. **\`14\` \`senior_experience_videos\` Asset Reachability:** **UNVERIFIED** on live Supabase rows.
5. **Legacy SQLite Account (\`1\` row) & Transient Scope:** Scope decision needed for \`pending_registrations\` (\`3\`), \`user_sessions\` (\`12\`), and the \`1\` legacy SQLite user.

### Required Owner Approvals & Go / No-Go Recommendation
- **Required Owner Approvals:** (1) Approve applying the updated \`86\`-table DDL to MilesWeb MariaDB; (2) Approve read-only export + \`MAX(CHAR_LENGTH)\` & \`senior_experience_videos\` URL audit; (3) Confirm live Brevo OTP delivery on MilesWeb; (4) Approve cutover scope for \`pending_registrations\`, \`user_sessions\`, and legacy SQLite.
- **Recommendation:** **NO-GO** for immediate production data migration until the \`5\` blockers and owner approvals above are completed.
