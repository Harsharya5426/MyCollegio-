<?php
declare(strict_types=1);

/**
 * Environment loader & validator (PHP 8.2 compatible).
 * Reads .env from php-app/private/.env (outside public web root).
 */
final class Env
{
    private static bool $loaded = false;
    private static array $cache = [];

    public static function load(?string $envFile = null): void
    {
        if (self::$loaded) {
            return;
        }
        self::$loaded = true;
        $path = $envFile ?? dirname(__DIR__) . '/.env';
        if (!is_file($path) || !is_readable($path)) {
            return;
        }
        $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) {
            return;
        }
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                continue;
            }
            $eqPos = strpos($trimmed, '=');
            if ($eqPos === false) {
                continue;
            }
            $key = trim(substr($trimmed, 0, $eqPos));
            $val = trim(substr($trimmed, $eqPos + 1));
            if ((str_starts_with($val, '"') && str_ends_with($val, '"')) ||
                (str_starts_with($val, "'") && str_ends_with($val, "'"))) {
                $val = substr($val, 1, -1);
            }
            if ($key !== '' && getenv($key) === false && !array_key_exists($key, $_ENV)) {
                $_ENV[$key] = $val;
                self::$cache[$key] = $val;
            }
        }
    }

    public static function get(string $key, ?string $default = null): ?string
    {
        self::load();
        if (array_key_exists($key, $_ENV)) {
            return (string)$_ENV[$key];
        }
        $g = getenv($key);
        if ($g !== false) {
            return (string)$g;
        }
        return self::$cache[$key] ?? $default;
    }

    public static function corsOrigins(): array
    {
        $raw = self::get('CORS_ALLOWED_ORIGINS')
            ?? self::get('ALLOWED_ORIGINS')
            ?? self::get('CORS_ORIGINS')
            ?? '';
        $parts = array_filter(array_map(
            static fn(string $s): string => rtrim(trim($s), '/'),
            explode(',', $raw)
        ));
        foreach (['FRONTEND_URL', 'BACKEND_URL', 'APP_URL'] as $urlKey) {
            $u = rtrim(trim((string)self::get($urlKey, '')), '/');
            if ($u !== '') {
                $parts[] = $u;
            }
        }
        return array_values(array_unique($parts));
    }

    public static function validateProduction(): void
    {
        $nodeEnv = strtolower((string)self::get('NODE_ENV', self::get('APP_ENV', 'development')));
        if ($nodeEnv !== 'production') {
            return;
        }
        $secret = (string)self::get('APP_SECRET', self::get('SESSION_SECRET', ''));
        if ($secret === '' || $secret === 'mycollegio-dev-secret-do-not-use-in-prod' || strlen($secret) < 32) {
            throw new RuntimeException('FATAL: APP_SECRET/SESSION_SECRET must be >= 32 characters in production.');
        }
        if (count(self::corsOrigins()) === 0) {
            throw new RuntimeException('FATAL: CORS_ALLOWED_ORIGINS or ALLOWED_ORIGINS must be configured in production.');
        }
        $provider = (string)self::get('PAYMENT_PROVIDER', 'mock');
        if ($provider === 'mock' && self::get('ALLOW_MOCK_PAYMENT_IN_PROD') !== 'true') {
            throw new RuntimeException('FATAL: PAYMENT_PROVIDER=mock is blocked in production unless ALLOW_MOCK_PAYMENT_IN_PROD=true.');
        }
        if ($provider !== 'mock') {
            if (!self::get('PAYMENT_KEY_ID') || !self::get('PAYMENT_KEY_SECRET')) {
                throw new RuntimeException('FATAL: PAYMENT_KEY_ID and PAYMENT_KEY_SECRET are required for live payments.');
            }
            if (self::get('PAYMENT_WEBHOOK_SECRET', 'dev-webhook-secret') === 'dev-webhook-secret') {
                throw new RuntimeException('FATAL: PAYMENT_WEBHOOK_SECRET must not use the dev fallback in production.');
            }
        }
    }
}
