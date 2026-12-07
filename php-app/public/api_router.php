<?php
declare(strict_types=1);

/**
 * Public Web Entry Point for /api/* requests on MilesWeb Apache.
 * Private application files live OUTSIDE the public document root in ../private/.
 */
$privateRoot = dirname(__DIR__) . '/private';
require_once $privateRoot . '/core/Router.php';

Router::loadCore();
Env::load($privateRoot . '/.env');

try {
    Env::validateProduction();

    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $rawBody = file_get_contents('php://input') ?: '';
    $body = [];
    if ($rawBody !== '') {
        $decoded = json_decode($rawBody, true);
        if (is_array($decoded)) {
            $body = $decoded;
        }
    }
    if (empty($body) && !empty($_POST)) {
        $body = $_POST;
    }

    $headers = function_exists('getallheaders') ? (getallheaders() ?: []) : [];
    foreach ($_SERVER as $k => $v) {
        if (str_starts_with($k, 'HTTP_')) {
            $name = str_replace('_', '-', strtolower(substr($k, 5)));
            $headers[$name] ??= $v;
        }
    }

    Router::dispatch($method, $uriPath, $_GET, $body, $rawBody, $_COOKIE, $headers, $_SERVER);
} catch (Throwable $e) {
    Logger::log('error', 'Unhandled PHP API exception', ['message' => $e->getMessage()]);
    $isProd = strtolower((string)Env::get('NODE_ENV', Env::get('APP_ENV', 'development'))) === 'production';
    Response::error($isProd ? 'An unexpected server error occurred.' : $e->getMessage(), 500);
}
