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

    public static function audit(
        ?int $actorId,
        ?string $actorEmail,
        ?string $actorRole,
        string $action,
        ?string $targetType = null,
        ?string $targetId = null,
        string $outcome = 'success',
        array $metadata = [],
        ?string $ipAddress = null
    ): void {
        try {
            $metaJson = json_encode(self::redact($metadata), JSON_UNESCAPED_SLASHES);
            Database::run(
                'INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, outcome, metadata, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $actorId,
                    $actorEmail,
                    $actorRole,
                    $action,
                    $targetType,
                    $targetId,
                    $outcome,
                    $metaJson ?: '{}',
                    $ipAddress ?? 'unknown',
                ]
            );
        } catch (Throwable $e) {
            self::log('warn', 'Audit DB write failed; logged to file', [
                'action' => $action,
                'error' => $e->getMessage(),
            ]);
        }
    }

    public static function loginActivity(
        ?int $userId,
        ?string $identifier,
        ?string $role,
        string $eventType,
        string $status,
        ?string $reason = null,
        ?string $ipAddress = null,
        ?string $userAgent = null
    ): void {
        try {
            Database::run(
                'INSERT INTO login_activity_logs (user_id, identifier, role, event_type, status, reason, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $userId,
                    $identifier !== null ? substr($identifier, 0, 120) : null,
                    $role,
                    $eventType,
                    $status,
                    $reason,
                    $ipAddress ?? 'unknown',
                    $userAgent !== null ? substr($userAgent, 0, 250) : null,
                ]
            );
        } catch (Throwable $e) {
            self::log('warn', 'Login activity DB write failed', [
                'eventType' => $eventType,
                'error' => $e->getMessage(),
            ]);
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
