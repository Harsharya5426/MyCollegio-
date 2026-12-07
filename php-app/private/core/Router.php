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

        // Auth routes
        if ($upper === 'GET' && $uriPath === '/api/auth/csrf') {
            return AuthController::csrf($authContext, $cookies, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register') {
            return AuthController::register($body);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register/student') {
            return AuthController::register($body, 'student');
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/register/mentor') {
            return AuthController::register($body, 'senior');
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/verify-registration-otp') {
            return AuthController::verifyRegistrationOtp($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/login') {
            return AuthController::login($body, $server);
        }
        if ($upper === 'POST' && $uriPath === '/api/auth/logout') {
            return AuthController::logout($authContext, $server);
        }
        if ($upper === 'GET' && $uriPath === '/api/auth/me') {
            return AuthController::me($authContext);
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

        return Response::error('API endpoint not found.', 404);
    }
}
