<?php
declare(strict_types=1);

/**
 * Structured logger with automatic secret/token/OTP redaction.
 */
final class Logger
{
    private static function redact(array $ctx): array
    {
        $sensitive = ['password', 'password_hash', 'token', 'secret', 'api_key', 'apikey', 'otp', 'authorization', 'x-csrf-token'];
        $clean = [];
        foreach ($ctx as $k => $v) {
            $lk = strtolower((string)$k);
            $isSecret = false;
            foreach ($sensitive as $s) {
                if (str_contains($lk, $s)) {
                    $isSecret = true;
                    break;
                }
            }
            $clean[$k] = $isSecret ? '[REDACTED]' : (is_array($v) ? self::redact($v) : $v);
        }
        return $clean;
    }

    public static function log(string $level, string $message, array $context = []): void
    {
        $logDir = dirname(__DIR__) . '/logs';
        if (!is_dir($logDir)) {
            @mkdir($logDir, 0750, true);
        }
        $entry = json_encode([
            'ts' => gmdate('c'),
            'level' => strtoupper($level),
            'message' => $message,
            'context' => self::redact($context),
        ], JSON_UNESCAPED_SLASHES);

        if ($entry !== false) {
            @file_put_contents($logDir . '/app.log', $entry . PHP_EOL, FILE_APPEND | LOCK_EX);
        }
    }
}

final class Response
{
    public static bool $testMode = false;
    public static ?array $lastTestResponse = null;

    public static function json(array $payload, int $status = 200): mixed
    {
        if (self::$testMode) {
            self::$lastTestResponse = ['status' => $status, 'body' => $payload];
            throw new ResponseSentException($status, $payload);
        }
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function error(string $message, int $status = 400, array $extra = []): mixed
    {
        return self::json(array_merge(['success' => false, 'error' => $message], $extra), $status);
    }
}

final class ResponseSentException extends RuntimeException
{
    public function __construct(
        public readonly int $statusCode,
        public readonly array $payload
    ) {
        parent::__construct('Response sent', $statusCode);
    }
}
