# MyCollegio — PHP 8.2 Implementation Roadmap

> **Goal:** Achieve 100% API, security, background-job, and frontend parity with Node.js (`221` endpoints) before deploying to MilesWeb Premium Shared Hosting.

## Phase Sequence & Dependencies

### Phase 1: Schema Alignment & Security Foundation (Prerequisite for Everything)
- **Fix all 15 SQL column mismatches** in existing PHP files (`AuthMiddleware.php`, `AuthController.php`, `AiController.php`, `PlatformController.php`, `SecondaryController.php`, `OpportunitySyncService.php`) to match `database/schema.sql`.
- **Update `tests/php/run_tests.php`** to mirror `database/schema.sql` column names so tests catch schema drift.
- **Add server-side HTML dashboard gatekeeper** (`php-app/public/page_guard.php` + `.htaccess` rewrite) for `/student-dashboard`, `/mentor-dashboard`, `/admin-dashboard`, `/admin.html`, `/dashboard`.
- **Add `audit_logs` & `login_logs` persistence** in `Logger.php` / `AuditService.php`, plus idle-timeout enforcement (`SESSION_IDLE_MINUTES`, `ADMIN_IDLE_MINUTES`) in `AuthMiddleware.php`.
- **Complexity:** Low–Medium

### Phase 2: Complete Authentication, Profiles & RBAC (`22/22` Auth Routes)
- **Dependencies:** Phase 1.
- **Files:** `AuthController.php`, `PasswordService.php`, `OtpDeliveryService.php`, `Router.php`.
- **Scope:**
  - `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` (OTP-based reset + session revocation)
  - `POST /api/auth/resend-registration-otp`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`
  - `POST /api/auth/admin/login`, `POST /api/auth/admin/verify-2fa`, `POST /api/auth/register/admin`
  - `POST /api/auth/google` (Google ID token verification via `HttpClient` to `oauth2.googleapis.com`)
  - `POST /api/auth/demo-login` (non-production guard)
  - `PUT /api/auth/profile`, `PUT /api/auth/dream-college`, `POST /api/auth/role-upgrade`, `DELETE /api/auth/account`
- **Complexity:** Medium–High

### Phase 3: Payments, Counselling Services, Coupons & Referrals (`15/15` Routes)
- **Dependencies:** Phase 2.
- **Files:** `PlatformController.php` (or split into `PaymentsController.php`, `CounsellingServicesController.php`), `PaymentService.php`, `Router.php`.
- **Scope:**
  - `POST /api/payments/create-order` (server-side pricing, coupon validation, idempotency key, Razorpay Orders API)
  - `POST /api/payments/verify`, `POST /api/payments/:id/refund`, idempotent `POST /api/payments/webhook` state transitions
  - `POST /api/coupons/validate`, `GET /api/referrals/me`
  - Full `/api/counselling-services/*` suite (list, detail, initiate purchase, verify, student purchases, admin assign/status).
- **Complexity:** High

### Phase 4: Predictor, Admissions, Recommendations & Announcements Sync (`26/26` Routes + Cron)
- **Dependencies:** Phase 1.
- **Files:** `PredictorController.php`, `AdmissionsController.php`, `AnnouncementsSyncService.php`, `php-app/private/cron/sync_announcements.php`, `Router.php`.
- **Scope:**
  - Complete `/api/predictor/*`, `/api/predict`, `/api/colleges/compare`, `/api/colleges/all`, `/api/counselling-authorities`, `/api/branches/list`, `/api/recommendations/dream-college`.
  - Port `src/routes/admissions.js` (13 routes) & `admission_counselling_service.js`.
  - **Replace stubbed `sync_announcements.php`** with real external announcement fetching + idempotent upserts (`announcements_service.js` parity) + `/api/announcements/refresh`.
- **Complexity:** High

### Phase 5: Opportunities, Hackathons, Sync Controls & AI Feedback (`28/28` Routes + Cron)
- **Dependencies:** Phase 1, Phase 4.
- **Files:** `OpportunitiesController.php`, `OpportunitySyncService.php`, `AiController.php`, `Router.php`.
- **Scope:**
  - Port `/api/opportunities/*` and `/api/competitions/*` (`stats`, `sync-status`, `refresh`, `suggestions`, `featured`, `recommended`, `:id`, `:id/save`, `student/saved`) and `/api/hackathons/*` (`submit`, `saved`, `save`, `:id`).
  - Fix `OpportunitySyncService::deleteExpiredStrict48h()` audit log insert, preserve strict `UTC > deadline_utc + 48h` rule, invalid-deadline safety, deadline extension honoring, and no visitor-triggered sync.
  - Add `POST /api/ai/feedback`.
- **Complexity:** Medium–High

### Phase 6: Seniors, Zoom OAuth, Bookings, Reviews & Choice Filling (`39/39` Routes)
- **Dependencies:** Phase 2, Phase 3.
- **Files:** `ZoomService.php`, `SeniorsController.php`, `MentorReviewsController.php`, `ChoiceFillingController.php`, `CounsellingController.php`, `Router.php`.
- **Scope:**
  - Port `zoom_service.js` (Server-to-Server OAuth token caching + meeting creation).
  - Port `/api/seniors/*`, `/api/bookings*` (transactional double-booking prevention), `/api/zoom/config`, `/api/live-sessions`, `/api/book-slot`.
  - Port `/api/mentor-reviews/*`, `/api/choice-filling/*`, `/api/counselling/*` (fix `/api/counselling/choice-filling` role check).
- **Complexity:** High

### Phase 7: Documents, Senior Videos Streaming, Notifications & CMS (`21/21` Routes)
- **Dependencies:** Phase 2.
- **Files:** `DocumentsController.php`, `SeniorVideosController.php`, `NotificationsController.php`, `CmsController.php`, `Router.php`.
- **Scope:**
  - `GET /api/documents/:id/download` with ownership & path-traversal containment.
  - Full `/api/senior-videos/*` including HTTP Range streaming (`/stream/:filename`), `/thumbnail/:filename`, CRUD & moderation.
  - `/api/notifications/*` (mark-read, preferences) and `/api/cms/public`.
- **Complexity:** Medium

### Phase 8: Admin Suite & Data Integration Pipeline (`57/57` Routes)
- **Dependencies:** Phases 2–7.
- **Files:** `AdminController.php`, `DataIntegrationController.php`, `DataIntegrationService.php`, `Router.php`.
- **Scope:**
  - All 41 missing `/api/admin/*` endpoints (analytics, users, cutoffs CSV/JSON upload/CRUD/dedupe/sync, hackathons moderation, coupons, payments, CMS, videos, audit logs, system health, provider sync controls).
  - All 14 `/api/integration/*` endpoints (sources CRUD, sync triggers, sync logs, verification queue).
- **Complexity:** High
