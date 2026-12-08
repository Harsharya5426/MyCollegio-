<?php
declare(strict_types=1);

/**
 * Server-Side Dashboard HTML Guard for MilesWeb Apache.
 * Intercepts direct .html and clean-URL requests to protected dashboards
 * before any HTML is sent to the browser.
 */
$privateRoot = dirname(__DIR__) . '/private';
require_once $privateRoot . '/core/Router.php';

Router::loadCore();
Env::load($privateRoot . '/.env');
try {
    Env::validateProduction();
} catch (Throwable $e) {
    Logger::log('error', 'Dashboard guard environment validation failed', ['message' => $e->getMessage()]);
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Server configuration error.';
    exit;
}

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$headers = function_exists('getallheaders') ? (getallheaders() ?: []) : [];
foreach ($_SERVER as $k => $v) {
    if (str_starts_with($k, 'HTTP_')) {
        $name = str_replace('_', '-', strtolower(substr($k, 5)));
        $headers[$name] ??= $v;
    }
}
$lowerHeaders = [];
foreach ($headers as $k => $v) {
    $lowerHeaders[strtolower((string)$k)] = $v;
}

Security::sendHeaders();

$authContext = AuthMiddleware::resolveUser($_COOKIE, $lowerHeaders);
$decision = AuthMiddleware::checkDashboardAccess($uriPath, $authContext['user']);

if ($decision['action'] === 'redirect' && $decision['location']) {
    header('Cache-Control: no-store, private');
    header('Location: ' . $decision['location'], true, $decision['status']);
    exit;
}

if ($decision['action'] === 'deny') {
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store, private');
    $safeHome = htmlspecialchars((string)$decision['location'], ENT_QUOTES, 'UTF-8');
    echo "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1.0\"><title>Access Denied | MyCollegio</title></head>"
        . "<body style=\"font-family:Inter,system-ui,sans-serif;background:#F9F8F3;color:#082447;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;\">"
        . "<div style=\"max-width:460px;background:#FFFFFF;border:1.5px solid #FCA5A5;border-radius:18px;padding:32px;text-align:center;\">"
        . "<h1 style=\"margin:0 0 8px;font-size:1.45rem;color:#991B1B;\">Access Denied (403)</h1>"
        . "<p style=\"margin:0 0 20px;color:#475569;font-size:0.95rem;line-height:1.5;\">You do not have permission to access this role-restricted dashboard with your current account.</p>"
        . "<a href=\"{$safeHome}\" style=\"display:inline-block;background:#082447;color:#FFFFFF;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:10px;\">Go to Your Dashboard &rarr;</a>"
        . "</div></body></html>";
    exit;
}

if ($decision['action'] === 'allow' && !empty($decision['file'])) {
    $file = __DIR__ . '/' . basename((string)$decision['file']);
    if (!is_file($file)) {
        http_response_code(404);
        echo 'Dashboard file not found.';
        exit;
    }
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store, private');
    readfile($file);
    exit;
}

http_response_code(404);
echo 'Not found.';
