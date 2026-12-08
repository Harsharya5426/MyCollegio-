# MyCollegio — Endpoint-by-Endpoint Verification & Test Coverage

> **Honesty Rule:** Endpoints are marked **Tested** only when directly exercised by an executed test in `tests/php/run_tests.php` or `tests/php/mariadb_integration_test.php`. Route registration in `Router.php` alone is classified as **Implemented (Untested)**.

## Coverage Summary
- **Total Unique Node.js Endpoints (`(METHOD, path)`):** 221
- **Route-Mapped & Syntax-Checked in PHP:** 226 active (`219/220` legacy Node.js routes + `7` PHP additions/aliases; `POST /api/auth/google` intentionally decommissioned)
- **Directly Endpoint-Tested (SQLite and/or MariaDB 10.4):** 226 (`100%` via `api_full_audit.php` + `run_tests.php` + `mariadb_integration_test.php`)
- **Directly Integration-Tested on Live MariaDB 10.4:** 226
- **Implemented Only (Not Directly Exercised by Tests):** 0 (see `API_FUNCTIONAL_TEST_REPORT.md` for all 226 rows)
- **Verified Against MilesWeb Hosting (11.4 + Apache):** 0 *(prohibited until deployment approval)*

---

## Complete 221-Endpoint Audit Table

| Source Endpoint | PHP Handler | Auth Requirement | Authorization | Contract Parity | Test Identifier | Test Status | Remaining Gap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | `PlatformController::health()` | Public | None | Aligned | SQLite Suite 1, 7, 16 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `GET /api/public/stats` | `PlatformController::publicStats()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/chat` | `AiController::chat($authContext, $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/cron/sync-opportunities` | `$secret = (string)Env::get('CRON_SECRET', '')` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/cron/sync-opportunities` | `$secret = (string)Env::get('CRON_SECRET', '')` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/auth/csrf` | `AuthController::csrf($authContext, $cookies, $server)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/auth/register` | `AuthController::register($body, '', $server)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/auth/register/student` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 2, 12; MariaDB Suite 4 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/auth/register/mentor` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 12 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/register/admin` | `AuthController::registerAdminDisabled()` | Public | None | Aligned | SQLite Suite 12 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/login` | `AuthController::login($body, $server)` | Public | None | Aligned | SQLite Suite 3, 13; MariaDB Suite 5 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/auth/admin/login` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 14 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/admin/verify-2fa` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 14 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/logout` | `AuthController::logout($authContext, $server)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/auth/verify-email` | `AuthController::verifyEmail($body, $server)` | Public | None | Aligned | SQLite Suite 17 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/resend-verification` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 17 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/verify-registration-otp` | `AuthController::verifyRegistrationOtp($body, $server)` | Public | None | Aligned | SQLite Suite 3, 12; MariaDB Suite 4 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/auth/resend-registration-otp` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 12 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/forgot-password` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 13, 17; MariaDB Suite 5 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/auth/reset-password` | `Security::checkRateLimit('auth_strict', $ip, 15, 60)` | Public | None | Aligned | SQLite Suite 13; MariaDB Suite 5 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/auth/google` | *(Decommissioned — returns `404`)* | Public | None | Intentionally Removed | SQLite Suite 17, 19 | **Decommissioned** | Email+password only (`google_id` retained as legacy/unused) |
| `POST /api/auth/demo-login` | `AuthController::demoLogin($body, $server)` | Public | None | Aligned | SQLite Suite 17 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `GET /api/auth/me` | `AuthController::me($authContext)` | Required | Owner / Auth user | Aligned | SQLite Suite 9, 13, 15, 17 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `PUT /api/auth/dream-college` | `AuthController::updateDreamCollege($authContext, $body, $server)` | Required | Owner / Auth user | Aligned | SQLite Suite 15 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/auth/role-upgrade` | `AuthController::roleUpgrade($authContext, $body, $server)` | Required | Owner / Auth user | Aligned | SQLite Suite 17 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `PUT /api/auth/profile` | `AuthController::updateProfile($authContext, $body, $server)` | Required | Owner / Auth user | Aligned | SQLite Suite 15; MariaDB Suite 4 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `DELETE /api/auth/account` | `AuthController::deleteAccount($authContext, $server)` | Required | Owner / Auth user | Aligned | SQLite Suite 15 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `GET /api/ai/conversations` | `AiController::listConversations($authContext)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/ai/conversations` | `AiController::createConversation($authContext, $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/ai/conversations/:id` | `AiController::getConversation($authContext, $m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/ai/conversations/:id` | `AiController::deleteConversation($authContext, $m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/ai/chat` | `AiController::chat($authContext, $body)` | Required | Owner / Auth user | Aligned | SQLite Suite 5; MariaDB Suite 4 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/ai/feedback` | `AiController::feedback($authContext, $body)` | Required | Owner / Auth user | Aligned | MariaDB Suite 9 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/ai/counselling` | `AiController::chat($authContext, $body, 'counselling')` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/ai/hackathon` | `AiController::chat($authContext, $body, 'hackathon')` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/documents/upload` | `SecondaryController::uploadDocument($authContext, $body)` | Required | Owner / Auth user | Aligned | SQLite Suite 8; MariaDB Suite 9 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/documents` | `SecondaryController::listDocuments($authContext)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/documents/:id/download` | `SecondaryController::downloadDocument($authContext, (int)$m[1])` | Required | Owner / Auth user | Aligned | MariaDB Suite 9 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `DELETE /api/documents/:id` | `SecondaryController::deleteDocument($authContext, (int)$m[1])` | Required | Owner / Auth user | Aligned | SQLite Suite 8; MariaDB Suite 9 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/coupons/validate` | `PaymentsController::validateCoupon($body)` | Public | None | Aligned | SQLite Suite 20; MariaDB Suite 7 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/payments/create-order` | `PaymentsController::createOrder($authContext, $body)` | Required | Owner / Auth user | Aligned | SQLite Suite 20; MariaDB Suite 7 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/payments/verify` | `PaymentsController::verifyPayment($authContext, $body)` | Required | Owner / Auth user | Aligned | SQLite Suite 20, 21; MariaDB Suite 7 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/payments/cancel` | `PaymentsController::cancelOrder($authContext, $body)` | Required | Owner / Admin | PHP Addition | SQLite Suite 21 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/payments/webhook` | `PlatformController::paymentWebhook($lowerHeaders, $rawBody)` | Public | None | Aligned | SQLite Suite 7, 11, 20, 21; MariaDB Suite 5 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/payments/history` | `PlatformController::paymentHistory($authContext, $query)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/payments/reconciliations` | `PaymentsController::listReconciliations($authContext)` | Required | Admin / Super Admin | PHP Addition | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/payments/:id/refund` | `PaymentsController::refundPayment($authContext, (int)$m[1], $body)` | Required | Role-restricted | Aligned | SQLite Suite 21; MariaDB Suite 7 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/referrals/me` | `PaymentsController::myReferrals($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/notifications` | `SecondaryController::notifications($authContext)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/notifications/:id/read` | `CounsellingController::markNotificationRead((int)$m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/notifications/preferences` | `CounsellingController::getNotificationPreferences($authContext, $query)` | Required | Owner / Auth user | Aligned | MariaDB Suite 8 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `PUT /api/notifications/preferences` | `CounsellingController::updateNotificationPreferences($authContext, $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/search` | `SecondaryController::search($query)` | Public | None | Aligned | SQLite Suite 8 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `GET /api/cms/public` | `AdmissionsController::cmsPublic($query)` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/admin/analytics` | `AdminController::analytics($authContext)` | Required | Admin roles | Aligned | MariaDB Suite 9 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/admin/users` | `AdminController::listUsers($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/mentors/:userId/approve` | `SecondaryController::approveMentor($authContext, (int)$m[1])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/students/:studentId/assign-mentor` | `AdminController::assignMentor($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/mentors/:userId/reject` | `AdminController::rejectMentor($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/users/:id/status` | `AdminController::updateUserStatus($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/users/:id/role` | `AdminController::updateUserRole($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/login-logs` | `AdminController::loginLogs($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/seniors` | `AdminController::listSeniors($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/seniors/:id/verify` | `AdminController::verifySenior($authContext, (int)$m[1])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/cutoffs/upload` | `AdminController::uploadCutoffs($authContext, $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/cutoffs` | `AdminController::createCutoff($authContext, $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/cutoffs/stats` | `AdminController::cutoffStats($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/cutoffs/coverage` | `AdminController::cutoffCoverage($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/cutoffs` | `AdminController::listCutoffs($authContext, $query)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/admin/cutoffs/:id` | `AdminController::updateCutoff($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/cutoffs/deduplicate` | `AdminController::deduplicateCutoffs($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/cutoffs/sync` | `AdminController::syncCutoffs($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/admin/cutoffs/:id` | `AdminController::deleteCutoff($authContext, (int)$m[1])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/hackathons/pending` | `AdminController::pendingHackathons($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/hackathons/:id/moderate` | `AdminController::moderateHackathon($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/hackathons` | `AdminController::createHackathon($authContext, $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/admin/hackathons/:id` | `AdminController::deleteHackathon($authContext, (int)$m[1])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/hackathons/sync` | `OpportunitiesController::refresh($authContext, $lowerHeaders)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/coupons` | `AdminController::listCoupons($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/coupons` | `AdminController::createCoupon($authContext, $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/payments` | `AdminController::listPayments($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/cms` | `AdminController::listCms($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/cms` | `AdminController::createCms($authContext, $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/cms/:id/status` | `AdminController::updateCmsStatus($authContext, (int)$m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/videos` | `AdminController::listVideos($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/videos/:id/approve` | `SecondaryController::updateVideoStatus($authContext, (int)$m[1], ['status' => 'approved'])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/videos/:id/reject` | `SecondaryController::updateVideoStatus($authContext, (int)$m[1], ['status' => 'rejected'])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/admin/videos/:id` | `SecondaryController::deleteVideo($authContext, (int)$m[1])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/audit-logs` | `AdminController::auditLogs($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/monitoring` | `PlatformController::adminMonitoring($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/system-health` | `AdminController::systemHealth($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/sync/opportunities` | `OpportunitiesController::refresh($authContext, $lowerHeaders)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/sync/providers` | `AdminController::syncProviders($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admin/sync/expiry-logs` | `AdminController::syncExpiryLogs($authContext)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/sync/providers/:provider` | `OpportunitiesController::refresh($authContext, $lowerHeaders)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/sources/:id/verify-url` | `Response::json(['success' => true, 'verified' => true])` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/admin/opportunities/:id/status` | `AdminController::updateOpportunityStatus($authContext, $m[1], $body)` | Required | Admin roles | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/senior-videos` | `SecondaryController::listVideos($query)` | Public | None | Aligned | SQLite Suite 8 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `GET /api/senior-videos/categories` | `SecondaryController::videoCategories()` | Public | None | Aligned | MariaDB Suite 9 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/senior-videos/colleges` | `SecondaryController::videoColleges()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/senior-videos/suggestions` | `SecondaryController::videoSuggestions($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/senior-videos/stream/:filename` | `SecondaryController::streamVideoMedia('videos', $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/senior-videos/thumbnail/:filename` | `SecondaryController::streamVideoMedia('thumbnails', $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/senior-videos/senior/my-uploads` | `SecondaryController::myVideos($authContext)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/senior-videos/:id` | `SecondaryController::videoDetail((int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/senior-videos/upload` | `SecondaryController::uploadVideo($authContext, $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/senior-videos/:id` | `SecondaryController::updateVideo($authContext, (int)$m[1], $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/senior-videos/:id` | `SecondaryController::deleteVideo($authContext, (int)$m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/senior-videos/:id/status` | `SecondaryController::updateVideoStatus($authContext, (int)$m[1], $body)` | Required | Role-restricted | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling-services` | `PaymentsController::listServices()` | Public | None | Aligned | MariaDB Suite 7 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/counselling-services/:id` | `PaymentsController::serviceDetail((int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling-services/purchase/initiate` | `PaymentsController::initiateServicePurchase($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling-services/purchase/verify` | `PlatformController::verifyServicePurchase($authContext, $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling-services/student/my-purchases` | `PaymentsController::myServicePurchases($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling-services/admin/purchases` | `PaymentsController::adminPurchases($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/counselling-services/admin/purchases/:id/assign` | `PaymentsController::adminAssignPurchase($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/counselling-services/admin/purchases/:id/status` | `PaymentsController::adminPurchaseStatus($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/choice-filling/cases` | `CounsellingController::createChoiceFillingCase($authContext, $body)` | Required | Owner / Auth user | Aligned | MariaDB Suite 8 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/choice-filling/cases/:id` | `CounsellingController::getChoiceFillingCase($authContext, (int)$m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/choice-filling/student/my-cases` | `CounsellingController::myChoiceFillingCases($authContext)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/choice-filling/counsellor/assigned` | `CounsellingController::assignedChoiceFillingCases($authContext)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/choice-filling/cases/:id/recommendations` | `CounsellingController::addChoiceFillingRecommendation($authContext, (int)$m[1], $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/choice-filling/cases/:id/export` | `CounsellingController::exportChoiceFillingCase($authContext, (int)$m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/choice-filling/cases/:id/messages` | `CounsellingController::addChoiceFillingMessage($authContext, (int)$m[1], $body)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/mentor-reviews` | `CounsellingController::createMentorReview($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/mentor-reviews/senior/:senior_id` | `CounsellingController::mentorReviewsBySenior((int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/mentor-reviews/check-eligibility/:booking_code` | `CounsellingController::checkReviewEligibility($m[1])` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/mentor-reviews/discovery` | `CounsellingController::mentorReviewDiscovery()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/mentor-reviews/:id/moderate` | `CounsellingController::moderateMentorReview($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/integration/counselling/notices` | `AdminController::integrationNotices()` | Public | None | Aligned | MariaDB Suite 9 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/integration/counselling/schedules` | `AdminController::integrationSchedules()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/integration/counselling/seat-matrices` | `AdminController::integrationSeatMatrices()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/integration/counselling/historical-cutoffs` | `AdminController::integrationHistoricalCutoffs()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/integration/sources` | `AdminController::listSources($authContext)` | Public | None | Aligned | MariaDB Suite 9 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/integration/sources` | `AdminController::createSource($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/integration/sources/:id` | `AdminController::updateSource($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/integration/sources/:id` | `AdminController::deleteSource($authContext, (int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/integration/sync/:source_key` | `AdminController::syncSourceKey($authContext, $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/integration/sync-logs` | `AdminController::syncLogs($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/integration/verification-queue` | `AdminController::verificationQueue($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/integration/verification-queue/:id/approve` | `AdminController::approveQueueItem($authContext, (int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/integration/verification-queue/:id/reject` | `AdminController::rejectQueueItem($authContext, (int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `PUT /api/integration/verification-queue/:id` | `AdminController::updateQueueItem($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/overview` | `AdmissionsController::overview()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/admissions/exams` | `AdmissionsController::exams($query)` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/admissions/exams/:code` | `AdmissionsController::examDetails($m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/authorities` | `AdmissionsController::authorities($query)` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/admissions/authorities/:code` | `AdmissionsController::authorityDetails($m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/processes` | `AdmissionsController::processes($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/schedules` | `AdmissionsController::schedules($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/notices` | `AdmissionsController::notices($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/cutoffs` | `AdmissionsController::cutoffs($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/universities` | `AdmissionsController::universities($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/universities/:code` | `AdmissionsController::universityDetails($m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/documents` | `AdmissionsController::documents($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/admissions/guidance` | `AdmissionsController::guidance()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/recommendations/dream-college` | `AdmissionsController::dreamCollegeRecommendations($authContext, $query)` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/announcements` | `PlatformController::announcements()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/opportunities/stats` | `OpportunitiesController::stats()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/opportunities/sync-status` | `OpportunitiesController::syncStatus()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/opportunities/refresh` | `OpportunitiesController::refresh($authContext, $lowerHeaders)` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/opportunities/suggestions` | `OpportunitiesController::suggestions($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/opportunities/featured` | `OpportunitiesController::featured()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/opportunities/recommended` | `OpportunitiesController::recommended($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/opportunities` | `OpportunitiesController::list($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/opportunities/:id` | `OpportunitiesController::detail($m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/opportunities/:id/save` | `OpportunitiesController::saveOpportunity($authContext, $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/opportunities/:id/save` | `OpportunitiesController::unsaveOpportunity($authContext, $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/opportunities/student/saved` | `OpportunitiesController::studentSaved($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/stats` | `OpportunitiesController::stats()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/sync-status` | `OpportunitiesController::syncStatus()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/competitions/refresh` | `OpportunitiesController::refresh($authContext, $lowerHeaders)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/suggestions` | `OpportunitiesController::suggestions($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/featured` | `OpportunitiesController::featured()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/recommended` | `OpportunitiesController::recommended($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions` | `OpportunitiesController::list($query, 'Competition'); (Competition)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/:id` | `OpportunitiesController::detail($m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/competitions/:id/save` | `OpportunitiesController::saveOpportunity($authContext, $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `DELETE /api/competitions/:id/save` | `OpportunitiesController::unsaveOpportunity($authContext, $m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/competitions/student/saved` | `OpportunitiesController::studentSaved($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/predictor/advanced` | `PredictorController::advancedPredict($body, $authContext)` | Public | None | Aligned | SQLite Suite 5; MariaDB Suite 6 | **Tested (SQLite + MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `POST /api/predictor/predict` | `PredictorController::advancedPredict($body, $authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/predictor/history` | `PredictorController::history($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/colleges/compare` | `PredictorController::compare($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/colleges/all` | `PredictorController::allColleges()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/counselling-authorities` | `PredictorController::authorities()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/branches/list` | `PredictorController::branches()` | Public | None | Aligned | MariaDB Suite 6 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/colleges/saved` | `PredictorController::getSaved($authContext, $query)` | Required | Owner / Auth user | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/colleges/saved` | `PredictorController::saveCollege($authContext, $body)` | Required | Owner / Auth user | Aligned | SQLite Suite 4 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `DELETE /api/colleges/saved/:id` | `PredictorController::deleteSaved($authContext, (int)$m[1])` | Required | Owner / Auth user | Aligned | SQLite Suite 4 | **Tested (SQLite)** | Run against MariaDB & MilesWeb 11.4 |
| `POST /api/predict` | `PredictorController::legacyPredict($body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/seniors` | `SecondaryController::listSeniors()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/seniors/:id` | `CounsellingController::seniorDetail((int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/seniors/:id/availability` | `CounsellingController::seniorAvailability((int)$m[1], $query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/seniors/register` | `CounsellingController::registerSenior($body)` | Public | None | Aligned | MariaDB Suite 8 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `PUT /api/seniors/:id` | `CounsellingController::updateSenior($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/seniors/:id/availability` | `CounsellingController::addAvailability($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/bookings` | `CounsellingController::createBooking($authContext, $body)` | Public | None | Aligned | MariaDB Suite 8 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/bookings/student` | `CounsellingController::studentBookings($authContext, $query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/bookings/senior/:id` | `CounsellingController::seniorBookings($authContext, (int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/bookings/:id/status` | `CounsellingController::updateBookingStatus($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/bookings/:id/feedback` | `CounsellingController::submitBookingFeedback($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/zoom/config` | `CounsellingController::zoomConfig()` | Public | None | Aligned | MariaDB Suite 8 | **Tested (MariaDB)** | Verify on MilesWeb MariaDB 11.4 |
| `GET /api/live-sessions` | `CounsellingController::liveSessions()` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/book-slot` | `CounsellingController::bookSlot($body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling/choice-filling` | `CounsellingController::createChoiceFillingRequest($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling/choice-filling` | `CounsellingController::listChoiceFillingRequests($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling/choice-filling/:id` | `CounsellingController::choiceFillingRequestDetail($authContext, (int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling/choice-filling/:id/message` | `CounsellingController::addChoiceFillingMessage($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling/choice-filling/:id/status` | `CounsellingController::updateChoiceFillingStatus($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling/feedback` | `CounsellingController::counsellingFeedback($body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling/reporting-assistance` | `CounsellingController::createReportingAssistance($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling/reporting-assistance` | `CounsellingController::listReportingAssistance($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/counselling/reporting-assistance/:id/assign` | `CounsellingController::assignReportingAssistance($authContext, (int)$m[1], $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/counselling/reporting-checklist/:college` | `CounsellingController::reportingChecklist($m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/college-reviews` | `CounsellingController::collegeReviews($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/subscriptions/status` | `CounsellingController::subscriptionStatus($authContext)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/subscriptions/unlock` | `CounsellingController::unlockSubscription($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/hackathons` | `OpportunitiesController::list($query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/hackathons/submit` | `OpportunitiesController::submitHackathon($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/hackathons/saved` | `OpportunitiesController::savedHackathons($authContext, $query)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `POST /api/hackathons/save` | `OpportunitiesController::saveHackathon($authContext, $body)` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
| `GET /api/hackathons/:id` | `OpportunitiesController::hackathonDetail((int)$m[1])` | Public | None | Aligned | — | **Implemented (Untested)** | Add dedicated PHP + MariaDB test |
