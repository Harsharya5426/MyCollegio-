<?php
declare(strict_types=1);

/**
 * Security Headers, Explicit CORS Allowlist, and Rate Limiter (PHP 8.2).
 */
final class Security
{
    public static function sendHeaders(): void
    {
        if (headers_sent()) {
            return;
        }
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
        header("Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; frame-src 'self' https://www.youtube.com https://youtube.com; connect-src 'self' https:;");
    }

    public static function isOriginAllowed(?string $origin): bool
    {
        if ($origin === null || trim($origin) === '') {
            return true;
        }
        $normalized = rtrim(trim($origin), '/');
        $allowed = Env::corsOrigins();
        if (in_array($normalized, $allowed, true)) {
            return true;
        }
        $env = strtolower((string)Env::get('NODE_ENV', Env::get('APP_ENV', 'development')));
        if ($env !== 'production' && preg_match('/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i', $normalized)) {
            return true;
        }
        return false;
    }

    public static function handleCors(string $method, ?string $origin): void
    {
        if (!headers_sent()) {
            header('Vary: Origin');
        }
        if ($origin !== null && $origin !== '') {
            if (!self::isOriginAllowed($origin)) {
                Logger::log('warn', 'CORS Rejection', ['origin' => $origin, 'method' => $method]);
                Response::error('Origin not allowed by CORS policy.', 403);
            }
            if (!headers_sent()) {
                header('Access-Control-Allow-Origin: ' . $origin);
                header('Access-Control-Allow-Credentials: true');
                header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
                header('Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token, X-Requested-With, X-Cron-Secret, Accept');
                header('Access-Control-Expose-Headers: X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After');
                header('Access-Control-Max-Age: 600');
            }
        }
        if (strtoupper($method) === 'OPTIONS') {
            if (Response::$testMode) {
                throw new ResponseSentException(204, []);
            }
            http_response_code(204);
            exit;
        }
    }

    public static function sanitizeText(mixed $val, int $maxLen = 2000): string
    {
        if (!is_string($val)) {
            return '';
        }
        $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $val) ?? '';
        return mb_substr(trim($clean), 0, $maxLen);
    }

    public static function checkRateLimit(string $prefix, string $ip, int $max = 120, int $windowSec = 60): void
    {
        $key = hash('sha256', "{$prefix}:{$ip}");
        $dir = dirname(__DIR__) . '/logs/ratelimit';
        if (!is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
        $file = $dir . '/' . $key . '.json';
        $now = time();
        $data = ['count' => 0, 'resetAt' => $now + $windowSec];
        if (is_file($file)) {
            $raw = @file_get_contents($file);
            $decoded = $raw ? json_decode($raw, true) : null;
            if (is_array($decoded) && ($decoded['resetAt'] ?? 0) > $now) {
                $data = $decoded;
            }
        }
        $data['count'] += 1;
        @file_put_contents($file, json_encode($data), LOCK_EX);

        if (!headers_sent()) {
            header('X-RateLimit-Limit: ' . $max);
            header('X-RateLimit-Remaining: ' . max(0, $max - $data['count']));
        }
        if ($data['count'] > $max) {
            if (!headers_sent()) {
                header('Retry-After: ' . max(1, $data['resetAt'] - $now));
            }
            Response::error('Too many requests. Please wait a moment and try again.', 429);
        }
    }
}
