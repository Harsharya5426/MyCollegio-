<?php
declare(strict_types=1);

/**
 * Central PHP 8.2 API Bootstrap & Router.
 * Preserves exact Node.js /api/* routes so public/*.html works unchanged.
 */
final class Router
{
    public static function loadCore(): void
    {
        date_default_timezone_set('UTC');
        $base = dirname(__DIR__);
        require_once $base . '/config/env.php';
        require_once $base . '/core/Database.php';
        require_once $base . '/core/Logger.php';
        require_once $base . '/middleware/Security.php';
        require_once $base . '/services/PasswordService.php';
        require_once $base . '/middleware/AuthMiddleware.php';
        require_once $base . '/services/HttpClient.php';
        require_once $base . '/services/OtpDeliveryService.php';
        require_once $base . '/services/GoogleTokenVerifier.php';
        require_once $base . '/services/OpportunitySyncService.php';
        require_once $base . '/services/AnnouncementsSyncService.php';
        require_once $base . '/services/ZoomService.php';
        require_once $base . '/controllers/AuthController.php';
        require_once $base . '/controllers/PredictorController.php';
        require_once $base . '/controllers/AdmissionsController.php';
        require_once $base . '/controllers/AiController.php';
        require_once $base . '/controllers/OpportunitiesController.php';
        require_once $base . '/controllers/PlatformController.php';
        require_once $base . '/controllers/PaymentsController.php';
        require_once $base . '/controllers/CounsellingController.php';
        require_once $base . '/controllers/AdminController.php';
        require_once $base . '/controllers/SecondaryController.php';
    }

    public static function dispatch(
        string $method,
        string $uriPath,
        array $query = [],
        array $body = [],
        string $rawBody = '',
        array $cookies = [],
        array $headers = [],
        array $server = []
    ): mixed {
        $lowerHeaders = [];
        foreach ($headers as $k => $v) {
            $lowerHeaders[strtolower((string)$k)] = $v;
        }
        $origin = $lowerHeaders['origin'] ?? null;

        Security::sendHeaders();
        Security::handleCors($method, $origin);

        $ip = (string)($server['REMOTE_ADDR'] ?? '127.0.0.1');
        Security::checkRateLimit('api', $ip, 300, 60);

        $authContext = AuthMiddleware::resolveUser($cookies, $lowerHeaders);
        AuthMiddleware::enforceCsrf($method, $uriPath, $authContext, $cookies, $lowerHeaders);

        $upper = strtoupper($method);

        // Health & Public Stats
        if ($upper === 'GET' && $uriPath === '/api/health') {
            return PlatformController::health();
        }
        if ($upper === 'GET' && $uriPath === '/api/public/stats') {
            return PlatformController::publicStats();
        }

        // Auth routes (with stricter per-IP rate limits on auth endpoints)
        if (str_starts_with($uriPath, '/api/auth/')) {
            Security::checkRateLimit('auth', $ip, 20, 60);
        }
        if ($upper === 'GET' && $uriPath === '/api/auth/csrf') {
            return AuthController::csrf($authContext, $cookies, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register') {
            return AuthController::register($body, '', $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register/student') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::register($body, 'student', $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register/mentor') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::register($body, 'senior', $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register/admin') {
            return AuthController::registerAdminDisabled();
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/verify-registration-otp') {
            return AuthController::verifyRegistrationOtp($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/resend-registration-otp') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::resendRegistrationOtp($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/verify-email') {
            return AuthController::verifyEmail($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/resend-verification') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::resendVerification($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/forgot-password') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::forgotPassword($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/reset-password') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::resetPassword($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/login') {
            return AuthController::login($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/admin/login') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::adminLogin($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/admin/verify-2fa') {
            Security::checkRateLimit('auth_strict', $ip, 15, 60);
            return AuthController::verifyAdminTwoFactor($body, $server);
        }
        if ($upper === 'GET' && $uriPath === '/api/auth/google/config') {
            return AuthController::googleConfig();
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/google') {
            return AuthController::googleLogin($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/demo-login') {
            return AuthController::demoLogin($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/logout') {
            return AuthController::logout($authContext, $server);
        }
        if ($upper === 'GET' && $uriPath === '/api/auth/me') {
            return AuthController::me($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/auth/profile') {
            return AuthController::getProfile($authContext);
        }
        if (($upper === 'PUT' || $upper === 'PATCH') && $uriPath === '/api/auth/profile') {
            return AuthController::updateProfile($authContext, $body, $server);
        }
        if ($upper === 'PUT' && $uriPath === '/api/auth/dream-college') {
            return AuthController::updateDreamCollege($authContext, $body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/role-upgrade') {
            return AuthController::roleUpgrade($authContext, $body, $server);
        }
        if ($upper === 'DELETE' && $uriPath === '/api/auth/account') {
            return AuthController::deleteAccount($authContext, $server);
        }

        // Predictor & Shortlist
        if ($upper === 'POST' && ($uriPath === '/api/predictor/advanced' || $uriPath === '/api/predictor/predict')) {
            return PredictorController::advancedPredict($body, $authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/predict') {
            return PredictorController::legacyPredict($body);
        }
        if ($upper === 'GET' && $uriPath === '/api/predictor/history') {
            return PredictorController::history($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/colleges/compare') {
            return PredictorController::compare($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/colleges/all') {
            return PredictorController::allColleges();
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling-authorities') {
            return PredictorController::authorities();
        }
        if ($upper === 'GET' && $uriPath === '/api/branches/list') {
            return PredictorController::branches();
        }
        if ($upper === 'GET' && $uriPath === '/api/colleges/saved') {
            return PredictorController::getSaved($authContext, $query);
        }
        if ($upper === 'POST' && $uriPath === '/api/colleges/saved') {
            return PredictorController::saveCollege($authContext, $body);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/colleges/saved/(\d+)$#', $uriPath, $m)) {
            return PredictorController::deleteSaved($authContext, (int)$m[1]);
        }

        // Admissions, CMS Public & Recommendations
        if ($upper === 'GET' && $uriPath === '/api/admissions/overview') {
            return AdmissionsController::overview();
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/exams') {
            return AdmissionsController::exams($query);
        }
        if ($upper === 'GET' && preg_match('#^/api/admissions/exams/([^/]+)$#', $uriPath, $m)) {
            return AdmissionsController::examDetails($m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/authorities') {
            return AdmissionsController::authorities($query);
        }
        if ($upper === 'GET' && preg_match('#^/api/admissions/authorities/([^/]+)$#', $uriPath, $m)) {
            return AdmissionsController::authorityDetails($m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/processes') {
            return AdmissionsController::processes($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/schedules') {
            return AdmissionsController::schedules($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/notices') {
            return AdmissionsController::notices($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/cutoffs') {
            return AdmissionsController::cutoffs($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/universities') {
            return AdmissionsController::universities($query);
        }
        if ($upper === 'GET' && preg_match('#^/api/admissions/universities/([^/]+)$#', $uriPath, $m)) {
            return AdmissionsController::universityDetails($m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/documents') {
            return AdmissionsController::documents($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/admissions/guidance') {
            return AdmissionsController::guidance();
        }
        if ($upper === 'GET' && $uriPath === '/api/cms/public') {
            return AdmissionsController::cmsPublic($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/recommendations/dream-college') {
            return AdmissionsController::dreamCollegeRecommendations($authContext, $query);
        }

        // AI Assistant
        if ($upper === 'GET' && $uriPath === '/api/ai/conversations') {
            return AiController::listConversations($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/ai/conversations') {
            return AiController::createConversation($authContext, $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/ai/conversations/([^/]+)$#', $uriPath, $m)) {
            return AiController::getConversation($authContext, $m[1]);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/ai/conversations/([^/]+)$#', $uriPath, $m)) {
            return AiController::deleteConversation($authContext, $m[1]);
        }
        if ($upper === 'POST' && ($uriPath === '/api/ai/chat' || $uriPath === '/api/chat')) {
            return AiController::chat($authContext, $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/ai/counselling') {
            return AiController::chat($authContext, $body, 'counselling');
        }
        if ($upper === 'POST' && $uriPath === '/api/ai/hackathon') {
            return AiController::chat($authContext, $body, 'hackathon');
        }
        if ($upper === 'POST' && $uriPath === '/api/ai/feedback') {
            return AiController::feedback($authContext, $body);
        }

        // Opportunities, Competitions & Hackathons
        if ($upper === 'GET' && ($uriPath === '/api/opportunities/stats' || $uriPath === '/api/competitions/stats')) {
            return OpportunitiesController::stats();
        }
        if ($upper === 'GET' && ($uriPath === '/api/opportunities/sync-status' || $uriPath === '/api/competitions/sync-status')) {
            return OpportunitiesController::syncStatus();
        }
        if ($upper === 'POST' && ($uriPath === '/api/opportunities/refresh' || $uriPath === '/api/competitions/refresh')) {
            return OpportunitiesController::refresh($authContext, $lowerHeaders);
        }
        if ($upper === 'GET' && ($uriPath === '/api/opportunities/suggestions' || $uriPath === '/api/competitions/suggestions')) {
            return OpportunitiesController::suggestions($query);
        }
        if ($upper === 'GET' && ($uriPath === '/api/opportunities/featured' || $uriPath === '/api/competitions/featured')) {
            return OpportunitiesController::featured();
        }
        if ($upper === 'GET' && ($uriPath === '/api/opportunities/recommended' || $uriPath === '/api/competitions/recommended')) {
            return OpportunitiesController::recommended($authContext);
        }
        if ($upper === 'GET' && ($uriPath === '/api/opportunities/student/saved' || $uriPath === '/api/competitions/student/saved')) {
            return OpportunitiesController::studentSaved($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/opportunities') {
            return OpportunitiesController::list($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/competitions') {
            return OpportunitiesController::list($query, 'Competition');
        }
        if ($upper === 'POST' && preg_match('#^/api/(?:opportunities|competitions)/([^/]+)/save$#', $uriPath, $m)) {
            return OpportunitiesController::saveOpportunity($authContext, $m[1]);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/(?:opportunities|competitions)/([^/]+)/save$#', $uriPath, $m)) {
            return OpportunitiesController::unsaveOpportunity($authContext, $m[1]);
        }
        if ($upper === 'GET' && preg_match('#^/api/(?:opportunities|competitions)/([^/]+)$#', $uriPath, $m)) {
            return OpportunitiesController::detail($m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/hackathons') {
            return OpportunitiesController::list($query);
        }
        if ($upper === 'POST' && $uriPath === '/api/hackathons/submit') {
            return OpportunitiesController::submitHackathon($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/hackathons/saved') {
            return OpportunitiesController::savedHackathons($authContext, $query);
        }
        if ($upper === 'POST' && $uriPath === '/api/hackathons/save') {
            return OpportunitiesController::saveHackathon($authContext, $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/hackathons/(\d+)$#', $uriPath, $m)) {
            return OpportunitiesController::hackathonDetail((int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/announcements') {
            return PlatformController::announcements();
        }
        if (($upper === 'GET' || $upper === 'POST') && $uriPath === '/api/announcements/refresh') {
            return AdminController::refreshAnnouncements($authContext, $lowerHeaders);
        }

        // Payments, Coupons, Referrals & Counselling Services
        if ($upper === 'POST' && $uriPath === '/api/coupons/validate') {
            return PaymentsController::validateCoupon($body);
        }
        if ($upper === 'POST' && $uriPath === '/api/payments/create-order') {
            return PaymentsController::createOrder($authContext, $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/payments/verify') {
            return PaymentsController::verifyPayment($authContext, $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/payments/webhook') {
            return PlatformController::paymentWebhook($lowerHeaders, $rawBody);
        }
        if ($upper === 'GET' && $uriPath === '/api/payments/history') {
            return PlatformController::paymentHistory($authContext, $query);
        }
        if ($upper === 'POST' && preg_match('#^/api/payments/(\d+)/refund$#', $uriPath, $m)) {
            return PaymentsController::refundPayment($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/referrals/me') {
            return PaymentsController::myReferrals($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling-services') {
            return PaymentsController::listServices();
        }
        if ($upper === 'GET' && preg_match('#^/api/counselling-services/(\d+)$#', $uriPath, $m)) {
            return PaymentsController::serviceDetail((int)$m[1]);
        }
        if ($upper === 'POST' && $uriPath === '/api/counselling-services/purchase/initiate') {
            return PaymentsController::initiateServicePurchase($authContext, $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/counselling-services/purchase/verify') {
            return PlatformController::verifyServicePurchase($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling-services/student/my-purchases') {
            return PaymentsController::myServicePurchases($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling-services/admin/purchases') {
            return PaymentsController::adminPurchases($authContext);
        }
        if ($upper === 'PUT' && preg_match('#^/api/counselling-services/admin/purchases/(\d+)/assign$#', $uriPath, $m)) {
            return PaymentsController::adminAssignPurchase($authContext, (int)$m[1], $body);
        }
        if ($upper === 'PUT' && preg_match('#^/api/counselling-services/admin/purchases/(\d+)/status$#', $uriPath, $m)) {
            return PaymentsController::adminPurchaseStatus($authContext, (int)$m[1], $body);
        }

        // Cron webhook fallback (strictly protected by X-Cron-Secret)
        if (($upper === 'POST' || $upper === 'GET') && $uriPath === '/api/cron/sync-opportunities') {
            $secret = (string)Env::get('CRON_SECRET', '');
            $provided = (string)($lowerHeaders['x-cron-secret'] ?? '');
            if ($secret === '' || !hash_equals($secret, $provided)) {
                return Response::error('Unauthorized: valid X-Cron-Secret required.', 401);
            }
            return Response::json(['success' => true, 'result' => OpportunitySyncService::syncAll('web_cron')]);
        }

        // Admin monitoring, CRUD, moderation & sync controls
        if ($upper === 'GET' && $uriPath === '/api/admin/monitoring') {
            return PlatformController::adminMonitoring($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/analytics') {
            return AdminController::analytics($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/users') {
            return AdminController::listUsers($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/mentors/(\d+)/approve$#', $uriPath, $m)) {
            return SecondaryController::approveMentor($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/mentors/(\d+)/reject$#', $uriPath, $m)) {
            return AdminController::rejectMentor($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/students/(\d+)/assign-mentor$#', $uriPath, $m)) {
            return AdminController::assignMentor($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/users/(\d+)/status$#', $uriPath, $m)) {
            return AdminController::updateUserStatus($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/users/(\d+)/role$#', $uriPath, $m)) {
            return AdminController::updateUserRole($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/login-logs') {
            return AdminController::loginLogs($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/seniors') {
            return AdminController::listSeniors($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/seniors/(\d+)/verify$#', $uriPath, $m)) {
            return AdminController::verifySenior($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/cutoffs/upload') {
            return AdminController::uploadCutoffs($authContext, $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/cutoffs') {
            return AdminController::createCutoff($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/cutoffs/stats') {
            return AdminController::cutoffStats($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/cutoffs/coverage') {
            return AdminController::cutoffCoverage($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/cutoffs') {
            return AdminController::listCutoffs($authContext, $query);
        }
        if ($upper === 'PUT' && preg_match('#^/api/admin/cutoffs/(\d+)$#', $uriPath, $m)) {
            return AdminController::updateCutoff($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/cutoffs/deduplicate') {
            return AdminController::deduplicateCutoffs($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/cutoffs/sync') {
            return AdminController::syncCutoffs($authContext);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/admin/cutoffs/(\d+)$#', $uriPath, $m)) {
            return AdminController::deleteCutoff($authContext, (int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/hackathons/pending') {
            return AdminController::pendingHackathons($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/hackathons/(\d+)/moderate$#', $uriPath, $m)) {
            return AdminController::moderateHackathon($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/hackathons/sync') {
            return OpportunitiesController::refresh($authContext, $lowerHeaders);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/hackathons') {
            return AdminController::createHackathon($authContext, $body);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/admin/hackathons/(\d+)$#', $uriPath, $m)) {
            return AdminController::deleteHackathon($authContext, (int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/coupons') {
            return AdminController::listCoupons($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/coupons') {
            return AdminController::createCoupon($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/payments') {
            return AdminController::listPayments($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/cms') {
            return AdminController::listCms($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/cms') {
            return AdminController::createCms($authContext, $body);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/cms/(\d+)/status$#', $uriPath, $m)) {
            return AdminController::updateCmsStatus($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/videos') {
            return AdminController::listVideos($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/videos/(\d+)/approve$#', $uriPath, $m)) {
            return SecondaryController::updateVideoStatus($authContext, (int)$m[1], ['status' => 'approved']);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/videos/(\d+)/reject$#', $uriPath, $m)) {
            return SecondaryController::updateVideoStatus($authContext, (int)$m[1], ['status' => 'rejected']);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/admin/videos/(\d+)$#', $uriPath, $m)) {
            return SecondaryController::deleteVideo($authContext, (int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/audit-logs') {
            return AdminController::auditLogs($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/system-health') {
            return AdminController::systemHealth($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/admin/sync/opportunities') {
            return OpportunitiesController::refresh($authContext, $lowerHeaders);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/sync/providers') {
            return AdminController::syncProviders($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/admin/sync/expiry-logs') {
            return AdminController::syncExpiryLogs($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/sync/providers/([^/]+)$#', $uriPath, $m)) {
            return OpportunitiesController::refresh($authContext, $lowerHeaders);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/sources/(\d+)/verify-url$#', $uriPath, $m)) {
            return Response::json(['success' => true, 'verified' => true]);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/opportunities/([^/]+)/status$#', $uriPath, $m)) {
            return AdminController::updateOpportunityStatus($authContext, $m[1], $body);
        }

        // Data Integration Pipeline (/api/integration/*)
        if ($upper === 'GET' && $uriPath === '/api/integration/counselling/notices') {
            return AdminController::integrationNotices();
        }
        if ($upper === 'GET' && $uriPath === '/api/integration/counselling/schedules') {
            return AdminController::integrationSchedules();
        }
        if ($upper === 'GET' && $uriPath === '/api/integration/counselling/seat-matrices') {
            return AdminController::integrationSeatMatrices();
        }
        if ($upper === 'GET' && $uriPath === '/api/integration/counselling/historical-cutoffs') {
            return AdminController::integrationHistoricalCutoffs();
        }
        if ($upper === 'GET' && $uriPath === '/api/integration/sources') {
            return AdminController::listSources($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/integration/sources') {
            return AdminController::createSource($authContext, $body);
        }
        if ($upper === 'PUT' && preg_match('#^/api/integration/sources/(\d+)$#', $uriPath, $m)) {
            return AdminController::updateSource($authContext, (int)$m[1], $body);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/integration/sources/(\d+)$#', $uriPath, $m)) {
            return AdminController::deleteSource($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/integration/sync/([^/]+)$#', $uriPath, $m)) {
            return AdminController::syncSourceKey($authContext, $m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/integration/sync-logs') {
            return AdminController::syncLogs($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/integration/verification-queue') {
            return AdminController::verificationQueue($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/integration/verification-queue/(\d+)/approve$#', $uriPath, $m)) {
            return AdminController::approveQueueItem($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/integration/verification-queue/(\d+)/reject$#', $uriPath, $m)) {
            return AdminController::rejectQueueItem($authContext, (int)$m[1]);
        }
        if ($upper === 'PUT' && preg_match('#^/api/integration/verification-queue/(\d+)$#', $uriPath, $m)) {
            return AdminController::updateQueueItem($authContext, (int)$m[1], $body);
        }

        // Senior Videos, Documents, Seniors, Bookings, Zoom, Mentor Reviews, Choice-Filling, Notifications, Search
        if ($upper === 'GET' && $uriPath === '/api/senior-videos/categories') {
            return SecondaryController::videoCategories();
        }
        if ($upper === 'GET' && $uriPath === '/api/senior-videos/colleges') {
            return SecondaryController::videoColleges();
        }
        if ($upper === 'GET' && $uriPath === '/api/senior-videos/suggestions') {
            return SecondaryController::videoSuggestions($query);
        }
        if ($upper === 'GET' && preg_match('#^/api/senior-videos/stream/([^/]+)$#', $uriPath, $m)) {
            return SecondaryController::streamVideoMedia('videos', $m[1]);
        }
        if ($upper === 'GET' && preg_match('#^/api/senior-videos/thumbnail/([^/]+)$#', $uriPath, $m)) {
            return SecondaryController::streamVideoMedia('thumbnails', $m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/senior-videos') {
            return SecondaryController::listVideos($query);
        }
        if ($upper === 'POST' && $uriPath === '/api/senior-videos/upload') {
            return SecondaryController::uploadVideo($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/senior-videos/senior/my-uploads') {
            return SecondaryController::myVideos($authContext);
        }
        if ($upper === 'GET' && preg_match('#^/api/senior-videos/(\d+)$#', $uriPath, $m)) {
            return SecondaryController::videoDetail((int)$m[1]);
        }
        if ($upper === 'PUT' && preg_match('#^/api/senior-videos/(\d+)$#', $uriPath, $m)) {
            return SecondaryController::updateVideo($authContext, (int)$m[1], $body);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/senior-videos/(\d+)$#', $uriPath, $m)) {
            return SecondaryController::deleteVideo($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/senior-videos/(\d+)/status$#', $uriPath, $m)) {
            return SecondaryController::updateVideoStatus($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/documents') {
            return SecondaryController::listDocuments($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/documents/upload') {
            return SecondaryController::uploadDocument($authContext, $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/documents/(\d+)/download$#', $uriPath, $m)) {
            return SecondaryController::downloadDocument($authContext, (int)$m[1]);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/documents/(\d+)$#', $uriPath, $m)) {
            return SecondaryController::deleteDocument($authContext, (int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/seniors') {
            return SecondaryController::listSeniors();
        }
        if ($upper === 'POST' && $uriPath === '/api/seniors/register') {
            return CounsellingController::registerSenior($body);
        }
        if ($upper === 'GET' && preg_match('#^/api/seniors/(\d+)$#', $uriPath, $m)) {
            return CounsellingController::seniorDetail((int)$m[1]);
        }
        if ($upper === 'PUT' && preg_match('#^/api/seniors/(\d+)$#', $uriPath, $m)) {
            return CounsellingController::updateSenior($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/seniors/(\d+)/availability$#', $uriPath, $m)) {
            return CounsellingController::seniorAvailability((int)$m[1], $query);
        }
        if ($upper === 'POST' && preg_match('#^/api/seniors/(\d+)/availability$#', $uriPath, $m)) {
            return CounsellingController::addAvailability($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/bookings') {
            return CounsellingController::createBooking($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/bookings/student') {
            return CounsellingController::studentBookings($authContext, $query);
        }
        if ($upper === 'GET' && preg_match('#^/api/bookings/senior/(\d+)$#', $uriPath, $m)) {
            return CounsellingController::seniorBookings($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/bookings/(\d+)/status$#', $uriPath, $m)) {
            return CounsellingController::updateBookingStatus($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && preg_match('#^/api/bookings/(\d+)/feedback$#', $uriPath, $m)) {
            return CounsellingController::submitBookingFeedback($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/zoom/config') {
            return CounsellingController::zoomConfig();
        }
        if ($upper === 'GET' && $uriPath === '/api/live-sessions') {
            return CounsellingController::liveSessions();
        }
        if ($upper === 'POST' && $uriPath === '/api/book-slot') {
            return CounsellingController::bookSlot($body);
        }
        if ($upper === 'POST' && $uriPath === '/api/mentor-reviews') {
            return CounsellingController::createMentorReview($authContext, $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/mentor-reviews/senior/(\d+)$#', $uriPath, $m)) {
            return CounsellingController::mentorReviewsBySenior((int)$m[1]);
        }
        if ($upper === 'GET' && preg_match('#^/api/mentor-reviews/check-eligibility/([^/]+)$#', $uriPath, $m)) {
            return CounsellingController::checkReviewEligibility($m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/mentor-reviews/discovery') {
            return CounsellingController::mentorReviewDiscovery();
        }
        if ($upper === 'PUT' && preg_match('#^/api/mentor-reviews/(\d+)/moderate$#', $uriPath, $m)) {
            return CounsellingController::moderateMentorReview($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/choice-filling/cases') {
            return CounsellingController::createChoiceFillingCase($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/choice-filling/student/my-cases') {
            return CounsellingController::myChoiceFillingCases($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/choice-filling/counsellor/assigned') {
            return CounsellingController::assignedChoiceFillingCases($authContext);
        }
        if ($upper === 'GET' && preg_match('#^/api/choice-filling/cases/(\d+)$#', $uriPath, $m)) {
            return CounsellingController::getChoiceFillingCase($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/choice-filling/cases/(\d+)/recommendations$#', $uriPath, $m)) {
            return CounsellingController::addChoiceFillingRecommendation($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/choice-filling/cases/(\d+)/export$#', $uriPath, $m)) {
            return CounsellingController::exportChoiceFillingCase($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/choice-filling/cases/(\d+)/messages$#', $uriPath, $m)) {
            return CounsellingController::addChoiceFillingMessage($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/counselling/choice-filling') {
            return CounsellingController::createChoiceFillingRequest($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling/choice-filling') {
            return CounsellingController::listChoiceFillingRequests($authContext);
        }
        if ($upper === 'GET' && preg_match('#^/api/counselling/choice-filling/(\d+)$#', $uriPath, $m)) {
            return CounsellingController::choiceFillingRequestDetail($authContext, (int)$m[1]);
        }
        if ($upper === 'POST' && preg_match('#^/api/counselling/choice-filling/(\d+)/message$#', $uriPath, $m)) {
            return CounsellingController::addChoiceFillingMessage($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && preg_match('#^/api/counselling/choice-filling/(\d+)/status$#', $uriPath, $m)) {
            return CounsellingController::updateChoiceFillingStatus($authContext, (int)$m[1], $body);
        }
        if ($upper === 'POST' && $uriPath === '/api/counselling/feedback') {
            return CounsellingController::counsellingFeedback($body);
        }
        if ($upper === 'POST' && $uriPath === '/api/counselling/reporting-assistance') {
            return CounsellingController::createReportingAssistance($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling/reporting-assistance') {
            return CounsellingController::listReportingAssistance($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/counselling/reporting-assistance/(\d+)/assign$#', $uriPath, $m)) {
            return CounsellingController::assignReportingAssistance($authContext, (int)$m[1], $body);
        }
        if ($upper === 'GET' && preg_match('#^/api/counselling/reporting-checklist/([^/]+)$#', $uriPath, $m)) {
            return CounsellingController::reportingChecklist($m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/college-reviews') {
            return CounsellingController::collegeReviews($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/subscriptions/status') {
            return CounsellingController::subscriptionStatus($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/subscriptions/unlock') {
            return CounsellingController::unlockSubscription($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/notifications') {
            return SecondaryController::notifications($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/notifications/(\d+)/read$#', $uriPath, $m)) {
            return CounsellingController::markNotificationRead((int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/notifications/preferences') {
            return CounsellingController::getNotificationPreferences($authContext, $query);
        }
        if ($upper === 'PUT' && $uriPath === '/api/notifications/preferences') {
            return CounsellingController::updateNotificationPreferences($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/search') {
            return SecondaryController::search($query);
        }

        $allowed = self::allowedMethodsForPath($uriPath);
        if (count($allowed) > 0) {
            if (!headers_sent()) {
                header('Allow: ' . implode(', ', $allowed));
            }
            return Response::error('Method not allowed for this endpoint.', 405, ['allowedMethods' => $allowed]);
        }

        return Response::error('API endpoint not found.', 404);
    }

    private static function allowedMethodsForPath(string $uriPath): array
    {
        $exactMap = [
            '/api/health' => ['GET'],
            '/api/public/stats' => ['GET'],
            '/api/auth/csrf' => ['GET'],
            '/api/auth/register' => ['POST'],
            '/api/auth/register/student' => ['POST'],
            '/api/auth/register/mentor' => ['POST'],
            '/api/auth/register/admin' => ['POST'],
            '/api/auth/verify-registration-otp' => ['POST'],
            '/api/auth/resend-registration-otp' => ['POST'],
            '/api/auth/verify-email' => ['POST'],
            '/api/auth/resend-verification' => ['POST'],
            '/api/auth/forgot-password' => ['POST'],
            '/api/auth/reset-password' => ['POST'],
            '/api/auth/login' => ['POST'],
            '/api/auth/admin/login' => ['POST'],
            '/api/auth/admin/verify-2fa' => ['POST'],
            '/api/auth/google' => ['POST'],
            '/api/auth/demo-login' => ['POST'],
            '/api/auth/logout' => ['POST'],
            '/api/auth/me' => ['GET'],
            '/api/auth/profile' => ['GET', 'PUT', 'PATCH'],
            '/api/auth/dream-college' => ['PUT'],
            '/api/auth/role-upgrade' => ['POST'],
            '/api/auth/account' => ['DELETE'],
            '/api/predictor/advanced' => ['POST'],
            '/api/colleges/saved' => ['GET', 'POST'],
            '/api/ai/conversations' => ['GET', 'POST'],
            '/api/ai/chat' => ['POST'],
            '/api/chat' => ['POST'],
            '/api/ai/counselling' => ['POST'],
            '/api/ai/hackathon' => ['POST'],
            '/api/opportunities' => ['GET'],
            '/api/hackathons' => ['GET'],
            '/api/competitions' => ['GET'],
            '/api/announcements' => ['GET'],
            '/api/payments/webhook' => ['POST'],
            '/api/payments/history' => ['GET'],
            '/api/counselling-services/purchase/verify' => ['POST'],
            '/api/cron/sync-opportunities' => ['GET', 'POST'],
            '/api/admin/monitoring' => ['GET'],
            '/api/senior-videos' => ['GET'],
            '/api/senior-videos/upload' => ['POST'],
            '/api/senior-videos/senior/my-uploads' => ['GET'],
            '/api/documents' => ['GET'],
            '/api/documents/upload' => ['POST'],
            '/api/seniors' => ['GET'],
            '/api/notifications' => ['GET'],
            '/api/search' => ['GET'],
            '/api/counselling/choice-filling' => ['GET'],
        ];
        if (isset($exactMap[$uriPath])) {
            return $exactMap[$uriPath];
        }
        $regexMap = [
            '#^/api/colleges/saved/\d+$#' => ['DELETE'],
            '#^/api/ai/conversations/[^/]+$#' => ['GET', 'DELETE'],
            '#^/api/admin/mentors/\d+/approve$#' => ['POST'],
            '#^/api/documents/\d+$#' => ['DELETE'],
        ];
        foreach ($regexMap as $re => $methods) {
            if (preg_match($re, $uriPath)) {
                return $methods;
            }
        }
        return [];
    }
}
