# MyCollegio — PHP 8.2 Feature Gap Register

> **Reference Baseline:** Node.js Express backend (`server.js` + `src/routes/` + `src/services/`) vs. current PHP 8.2 implementation (`php-app/private/`).

## Priority Legend
- **P0 (Critical Blocker):** Core auth, payments, security, or schema mismatches preventing safe cutover.
- **P1 (High — User-Facing Core):** Predictor, admissions, opportunities, bookings/Zoom, documents, announcements.
- **P2 (Medium — Portal & Moderation):** Choice filling, senior videos, mentor reviews, notifications, recommendations, CMS.
- **P3 (Admin & Operations):** Full admin CRUD, data integration pipeline, monitoring/audit UI endpoints.

---

## 1. Authentication, Registration, Password Reset, Email Verification, Google OAuth & Admin 2FA (`P0` — **Completed in Phase 2**)
- **Node.js Reference:** `src/routes/auth.js` (22 routes), `src/services/auth_service.js`, `src/middleware/auth.js`
- **Current PHP Coverage:** `22/22` Node.js auth routes (+ `GET /api/auth/profile` & `PATCH /api/auth/profile`) implemented in `AuthController.php` & `Router.php`.
- **Resolved in Phase 2:**
  - `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` (Brevo OTP, single-use `password_reset_tokens`, session revocation, bcrypt upgrade for legacy `scrypt` users).
  - `POST /api/auth/admin/login`, `POST /api/auth/admin/verify-2fa` (`two_factor_challenges`, 5-minute TTL, 5-attempt cap, single-use consumption).
  - `POST /api/auth/resend-registration-otp` (60s cooldown), `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/register/admin` (403 disabled), `POST /api/auth/google`, `POST /api/auth/demo-login`.
- **Remaining:** Live MariaDB 11.4 runtime verification.

## 2. User Profiles, Account Management & Role Upgrades (`P1` — **Completed in Phase 2**)
- **Node.js Reference:** `src/routes/auth.js`
- **Current PHP Coverage:** `5/5` (`GET/PUT/PATCH /api/auth/profile`, `PUT /api/auth/dream-college`, `POST /api/auth/role-upgrade`, `DELETE /api/auth/account`).

## 3. College Predictor, History, Comparison, Cutoffs & Counselling Authorities (`P1`)
- **Node.js Reference:** `src/routes/predictor.js` (11 routes including aliases)
- **Current PHP Coverage:** `4/11` (`POST /api/predictor/advanced`, `GET/POST/DELETE /api/colleges/saved`).
- **Gaps:**
  - `PredictorController::advancedPredict` omits `exam_code`, `quota`, `gender`, `round`, `home_state` weighting, and does not write to `predictor_history`.
  - Missing routes: `POST /api/predict` (alias), `GET /api/predictor/history`, `GET /api/colleges/compare`, `GET /api/colleges/all`, `GET /api/counselling-authorities`, `GET /api/branches/list`.

## 4. Admissions & Data Integrations (`P1` / `P3`)
- **Node.js Reference:** `src/routes/admissions.js` (13 routes), `src/routes/data_integration.js` (14 routes), `src/services/admission_counselling_service.js`, `src/services/data_integration_service.js`, `src/services/cutoff_ingestion_service.js`
- **Current PHP Coverage:** `0/27` routes.
- **Gaps:** Entire `/api/admissions/*` (exams, authorities, processes, schedules, notices, cutoffs, universities, documents, guidance) and `/api/integration/*` (sources CRUD, manual sync, sync logs, verification queue approve/reject) are absent.

## 5. Payments, Razorpay Orders, Verification, Refunds, Coupons & Referrals (`P0`)
- **Node.js Reference:** `src/routes/payments.js` (7 routes), `src/services/payment_service.js`
- **Current PHP Coverage:** `2/7` (`POST /api/payments/webhook`, `GET /api/payments/history`).
- **Gaps:**
  - `PlatformController::paymentWebhook` verifies HMAC signature and returns `200`, **but does not update `payments` or `service_purchases` state in DB**.
  - Missing routes: `POST /api/payments/create-order` (with server-side pricing & idempotency), `POST /api/payments/verify`, `POST /api/payments/:id/refund`, `POST /api/coupons/validate`, `GET /api/referrals/me`.

## 6. Counselling Services & Purchase Workflows (`P1`)
- **Node.js Reference:** `src/routes/counselling_services.js` (8 routes)
- **Current PHP Coverage:** `1/8` (`POST /api/counselling-services/purchase/verify`).
- **Gaps:** Missing `GET /api/counselling-services`, `GET /api/counselling-services/:id`, `POST /api/counselling-services/purchase/initiate`, `GET /api/counselling-services/student/my-purchases`, `GET /api/counselling-services/admin/purchases`, `PUT /api/counselling-services/admin/purchases/:id/assign`, `PUT /api/counselling-services/admin/purchases/:id/status`.

## 7. Zoom OAuth, Bookings, Availability & Live Sessions (`P1`)
- **Node.js Reference:** `src/routes/seniors.js` (14 routes), `src/services/zoom_service.js`
- **Current PHP Coverage:** `1/14` (`GET /api/seniors` only).
- **Gaps:** Missing Server-to-Server Zoom OAuth token exchange & meeting creation (`zoom_service.js`), double-booking transaction locks (`POST /api/bookings`), availability slots, `GET /api/zoom/config`, `GET /api/live-sessions`, `POST /api/book-slot`, and booking status/feedback routes.

## 8. Mentor Reviews & Senior Features (`P2`)
- **Node.js Reference:** `src/routes/mentor_reviews.js` (5 routes), `src/routes/seniors.js`
- **Current PHP Coverage:** `0/5` review routes; `1/14` senior routes (`GET /api/seniors` queries non-existent `seniors.verification_status`).
- **Gaps:** Missing `POST /api/mentor-reviews`, `GET /api/mentor-reviews/senior/:senior_id`, `GET /api/mentor-reviews/check-eligibility/:booking_code`, `GET /api/mentor-reviews/discovery`, `PUT /api/mentor-reviews/:id/moderate`, `POST /api/seniors/register`, `PUT /api/seniors/:id`.

## 9. Choice Filling & Counselling Workflows (`P2`)
- **Node.js Reference:** `src/routes/choice_filling.js` (7 routes), `src/routes/counselling.js` (13 routes)
- **Current PHP Coverage:** `1/20` (`GET /api/counselling/choice-filling` in `SecondaryController.php`, restricted to admin roles instead of student/mentor/admin).
- **Gaps:** Missing `/api/choice-filling/cases*`, reporting assistance requests/checklists, `GET /api/college-reviews`, `GET /api/subscriptions/status`, `POST /api/subscriptions/unlock`, `POST /api/counselling/feedback`.

## 10. Opportunities, Hackathons, Saved Items, Moderation & Recommendations (`P1`)
- **Node.js Reference:** `src/routes/opportunities.js` (11 routes x 2 mounts `/api/opportunities` & `/api/competitions`), `src/routes/hackathons.js` (5 routes), `src/routes/recommendations.js` (1 route)
- **Current PHP Coverage:** `3` list routes + `OpportunitySyncService.php` + `/api/cron/sync-opportunities`.
- **Gaps:** Missing `/api/opportunities/:id`, `/stats`, `/sync-status`, `/refresh`, `/suggestions`, `/featured`, `/recommended`, `/:id/save`, `/student/saved`, `/api/hackathons/submit`, `/api/hackathons/saved`, `/api/recommendations/dream-college`, and `/api/competitions/*` sub-routes.
- **Schema Mismatch (`P0`):** `OpportunitySyncService::deleteExpiredStrict48h()` inserts into `opportunity_expiry_audit_logs` using invalid column names (`opportunity_id`, `source_platform`, `expired_at`).

## 11. Admin Management, CMS, Audit Logs, Monitoring & Sync Controls (`P3`)
- **Node.js Reference:** `src/routes/admin.js` (43 routes), `src/routes/cms.js` (1 route)
- **Current PHP Coverage:** `2/44` (`/api/admin/monitoring`, `/api/admin/mentors/:id/approve`).
- **Gaps:** 41 admin routes missing (analytics, user status/role, login-logs, cutoffs upload/CRUD/dedupe/sync, hackathon moderation, coupons, payments, CMS CRUD + `/api/cms/public`, video approval/rejection, audit logs, system health, provider sync triggers, URL verification).

## 12. Documents, Downloads, Notifications & Preferences (`P1` / `P2`)
- **Node.js Reference:** `src/routes/documents.js` (4 routes), `src/routes/notifications.js` (4 routes)
- **Current PHP Coverage:** `3/4` documents (`GET`, `POST /upload`, `DELETE /:id`), `1/4` notifications (`GET`).
- **Gaps:**
  - Missing `GET /api/documents/:id/download` (authorized file streaming).
  - **Schema Mismatch (`P0`):** `SecondaryController` queries `documents.user_id`, `stored_path`, `file_size`, which do not exist in `database/schema.sql` (`student_email`, `stored_filename`, `size_bytes`).
  - Missing `POST /api/notifications/:id/read`, `GET /api/notifications/preferences`, `PUT /api/notifications/preferences`.

## 13. Senior Video Management, Streaming & Thumbnails (`P2`)
- **Node.js Reference:** `src/routes/senior_videos.js` (12 routes), `src/services/video_service.js`
- **Current PHP Coverage:** `3/12` (`GET /`, `POST /upload`, `GET /senior/my-uploads`).
- **Gaps:** Missing `GET /categories`, `GET /colleges`, `GET /suggestions`, `GET /stream/:filename` (Range requests), `GET /thumbnail/:filename`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `POST /:id/status`.

## 14. Official Admission Announcements & External Data Synchronization (`P1`)
- **Node.js Reference:** `src/routes/announcements.js`, `src/services/announcements_service.js`
- **Current PHP Coverage:** `GET /api/announcements` (DB read only), `php-app/private/cron/sync_announcements.php` (stubbed count query only).
- **Gaps:** `sync_announcements.php` does **not** fetch external official announcements or upsert new notices; `GET/POST /api/announcements/refresh` is also missing.

## 15. Remaining Routes & Server-Side Page Protection (`P0` / `P2`)
- **Dashboard HTML Protection (`P0`):** Node.js `server.js` enforces `protectDashboardPage()` on `/student-dashboard(.html)`, `/mentor-dashboard(.html)`, `/admin-dashboard(.html)`, `/admin.html`, `/dashboard(.html)`. `php-app/public/.htaccess` serves static `.html` directly without session/role enforcement.
- **AI Feedback (`P2`):** `POST /api/ai/feedback` is missing in `AiController.php`, and `chat_conversations`/`chat_messages` queries use wrong column names (`domain_hint`, `role`, `content`).
