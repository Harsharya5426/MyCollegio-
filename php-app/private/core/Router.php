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
        require_once $base . '/services/OpportunitySyncService.php';
        require_once $base . '/controllers/AuthController.php';
        require_once $base . '/controllers/PredictorController.php';
        require_once $base . '/controllers/AiController.php';
        require_once $base . '/controllers/OpportunitiesController.php';
        require_once $base . '/controllers/PlatformController.php';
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
        if ($upper === 'POST' && $uriPath === '/api/predictor/advanced') {
            return PredictorController::advancedPredict($body, $authContext);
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

        // Opportunities & Announcements
        if ($upper === 'GET' && ($uriPath === '/api/opportunities' || $uriPath === '/api/hackathons')) {
            return OpportunitiesController::list($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/competitions') {
            return OpportunitiesController::list($query, 'Competition');
        }
        if ($upper === 'GET' && $uriPath === '/api/announcements') {
            return PlatformController::announcements();
        }

        // Payments & Webhook
        if ($upper === 'POST' && $uriPath === '/api/payments/webhook') {
            return PlatformController::paymentWebhook($lowerHeaders, $rawBody);
        }
        if ($upper === 'GET' && $uriPath === '/api/payments/history') {
            return PlatformController::paymentHistory($authContext, $query);
        }
        if ($upper === 'POST' && $uriPath === '/api/counselling-services/purchase/verify') {
            return PlatformController::verifyServicePurchase($authContext, $body);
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

        // Admin monitoring & moderation
        if ($upper === 'GET' && $uriPath === '/api/admin/monitoring') {
            return PlatformController::adminMonitoring($authContext);
        }
        if ($upper === 'POST' && preg_match('#^/api/admin/mentors/(\d+)/approve$#', $uriPath, $m)) {
            return SecondaryController::approveMentor($authContext, (int)$m[1]);
        }

        // Senior Videos, Documents, Seniors, Notifications, Search, Choice-Filling
        if ($upper === 'GET' && $uriPath === '/api/senior-videos') {
            return SecondaryController::listVideos($query);
        }
        if ($upper === 'POST' && $uriPath === '/api/senior-videos/upload') {
            return SecondaryController::uploadVideo($authContext, $body);
        }
        if ($upper === 'GET' && $uriPath === '/api/senior-videos/senior/my-uploads') {
            return SecondaryController::myVideos($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/documents') {
            return SecondaryController::listDocuments($authContext);
        }
        if ($upper === 'POST' && $uriPath === '/api/documents/upload') {
            return SecondaryController::uploadDocument($authContext, $body);
        }
        if ($upper === 'DELETE' && preg_match('#^/api/documents/(\d+)$#', $uriPath, $m)) {
            return SecondaryController::deleteDocument($authContext, (int)$m[1]);
        }
        if ($upper === 'GET' && $uriPath === '/api/seniors') {
            return SecondaryController::listSeniors();
        }
        if ($upper === 'GET' && $uriPath === '/api/notifications') {
            return SecondaryController::notifications($authContext);
        }
        if ($upper === 'GET' && $uriPath === '/api/search') {
            return SecondaryController::search($query);
        }
        if ($upper === 'GET' && $uriPath === '/api/counselling/choice-filling') {
            return SecondaryController::listChoiceFilling($authContext);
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
