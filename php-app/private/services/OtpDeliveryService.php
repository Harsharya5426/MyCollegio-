<?php
declare(strict_types=1);

/**
 * Brevo Email-Only OTP Delivery Service (PHP 8.2).
 * Clearly distinguishes mocked, accepted, failed, and unknown delivery states
 * and never logs OTP values, passwords, or API keys.
 */
final class OtpDeliveryService
{
    private static function classifyHttpFailure(int $status, array $data, string $rawError): array
    {
        $code = (string)($data['code'] ?? '');
        $msg = strtolower((string)($data['message'] ?? $rawError));

        if ($status === 401 || $status === 403 || str_contains($msg, 'unauthorized') || str_contains($msg, 'api key')) {
            return ['auth_error', $code ?: 'BREVO_AUTH_FAILED'];
        }
        if ($status === 429 || str_contains($msg, 'rate') || str_contains($msg, 'too many')) {
            return ['rate_limited', $code ?: 'BREVO_RATE_LIMITED'];
        }
        if ($status === 400 && (str_contains($msg, 'sender') || str_contains($msg, 'from'))) {
            return ['invalid_sender', $code ?: 'BREVO_INVALID_SENDER'];
        }
        if ($status === 400 && (str_contains($msg, 'recipient') || str_contains($msg, 'to') || str_contains($msg, 'email'))) {
            return ['invalid_recipient', $code ?: 'BREVO_INVALID_RECIPIENT'];
        }
        if ($status === 0 && (str_contains($msg, 'timed out') || str_contains($msg, 'timeout'))) {
            return ['timeout', 'PROVIDER_TIMEOUT'];
        }
        if ($status === 0) {
            return ['network_or_tls', 'NETWORK_OR_TLS_ERROR'];
        }
        return ['provider_error', $code ?: ('HTTP_' . $status)];
    }

    public static function sendEmailOtp(string $toEmail, string $fullName, string $otp, string $purpose = 'Registration'): array
    {
        $correlationId = 'otp_' . bin2hex(random_bytes(6));

        if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
            Logger::log('warn', 'OTP delivery rejected: invalid recipient email', [
                'correlationId' => $correlationId,
                'provider' => 'brevo',
                'errorCategory' => 'invalid_recipient',
                'deliveryState' => 'failed',
            ]);
            return [
                'channel' => 'email',
                'provider' => 'brevo',
                'status' => 'failed',
                'deliveryState' => 'failed',
                'httpStatus' => 400,
                'errorCode' => 'INVALID_RECIPIENT',
                'errorCategory' => 'invalid_recipient',
                'correlationId' => $correlationId,
                'error' => 'Invalid recipient email address.',
            ];
        }

        $provider = strtolower((string)Env::get('EMAIL_PROVIDER', Env::get('BREVO_API_KEY') ? 'brevo' : 'mock'));
        $env = strtolower((string)Env::get('NODE_ENV', Env::get('APP_ENV', 'development')));

        if ($provider === 'mock') {
            if ($env === 'production') {
                Logger::log('error', 'OTP delivery blocked: mock provider disabled in production', [
                    'correlationId' => $correlationId,
                    'provider' => 'mock',
                    'errorCategory' => 'config_error',
                    'deliveryState' => 'failed',
                ]);
                return [
                    'channel' => 'email',
                    'provider' => 'brevo',
                    'status' => 'failed',
                    'deliveryState' => 'failed',
                    'httpStatus' => 503,
                    'errorCode' => 'MOCK_DISABLED_IN_PROD',
                    'errorCategory' => 'config_error',
                    'correlationId' => $correlationId,
                    'error' => 'Mock email delivery is disabled in production.',
                ];
            }
            return [
                'channel' => 'email',
                'provider' => 'mock',
                'status' => 'mocked',
                'deliveryState' => 'mocked',
                'correlationId' => $correlationId,
                'messageId' => 'mock_php_' . time(),
            ];
        }

        $apiKey = trim((string)Env::get('BREVO_API_KEY', ''));
        $fromEmail = trim((string)Env::get('EMAIL_FROM_ADDRESS', ''));
        $fromName = trim((string)Env::get('EMAIL_FROM_NAME', 'MyCollegio')) ?: 'MyCollegio';

        $isPlaceholderKey = $apiKey === '' || $apiKey === 'your_brevo_api_key_here';
        $isPlaceholderSender = !filter_var($fromEmail, FILTER_VALIDATE_EMAIL) || $fromEmail === 'your_verified_sender_email@example.com';

        if ($isPlaceholderKey || $isPlaceholderSender) {
            Logger::log('error', 'OTP delivery failed: missing or placeholder Brevo configuration', [
                'correlationId' => $correlationId,
                'provider' => 'brevo',
                'errorCategory' => 'config_error',
                'deliveryState' => 'failed',
            ]);
            return [
                'channel' => 'email',
                'provider' => 'brevo',
                'status' => 'failed',
                'deliveryState' => 'failed',
                'httpStatus' => 503,
                'errorCode' => 'BREVO_CONFIG_MISSING',
                'errorCategory' => 'config_error',
                'correlationId' => $correlationId,
                'error' => 'Missing valid BREVO_API_KEY or verified EMAIL_FROM_ADDRESS.',
            ];
        }

        $safePurpose = preg_replace('/[^A-Za-z0-9 _-]/', '', $purpose) ?: 'Verification';
        $payload = json_encode([
            'sender' => ['name' => $fromName, 'email' => $fromEmail],
            'to' => [['email' => $toEmail, 'name' => $fullName ?: $toEmail]],
            'subject' => "MyCollegio {$safePurpose} Verification Code",
            'textContent' => "Your MyCollegio 6-digit verification code is: {$otp}\nThis code expires in 10 minutes. Never share it with anyone.",
            'htmlContent' => '<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;">'
                . '<h2 style="color:#082447;">MyCollegio Verification</h2>'
                . '<p>Your 6-digit verification code is:</p>'
                . '<div style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#082447;margin:16px 0;">' . htmlspecialchars($otp, ENT_QUOTES, 'UTF-8') . '</div>'
                . '<p style="color:#64748b;font-size:13px;">This code expires in 10 minutes. Never share it with anyone.</p>'
                . '</div>',
        ], JSON_UNESCAPED_SLASHES);

        try {
            $resp = HttpClient::request(
                'POST',
                'https://api.brevo.com/v3/smtp/email',
                [
                    'accept' => 'application/json',
                    'api-key' => $apiKey,
                    'content-type' => 'application/json',
                ],
                $payload ?: '{}',
                10,
                ['api.brevo.com']
            );
        } catch (Throwable $e) {
            Logger::log('error', 'OTP delivery exception during Brevo HTTP request', [
                'correlationId' => $correlationId,
                'provider' => 'brevo',
                'errorCategory' => 'network_or_tls',
                'deliveryState' => 'failed',
            ]);
            return [
                'channel' => 'email',
                'provider' => 'brevo',
                'status' => 'failed',
                'deliveryState' => 'failed',
                'httpStatus' => 0,
                'errorCode' => 'HTTP_CLIENT_EXCEPTION',
                'errorCategory' => 'network_or_tls',
                'correlationId' => $correlationId,
                'error' => 'Email provider connection failed.',
            ];
        }

        $httpStatus = (int)($resp['status'] ?? 0);
        $data = json_decode((string)($resp['body'] ?? ''), true);
        if (!is_array($data)) {
            $data = [];
        }

        if (empty($resp['ok'])) {
            [$category, $errCode] = self::classifyHttpFailure($httpStatus, $data, (string)($resp['error'] ?? ''));
            Logger::log('error', 'Brevo OTP delivery failed', [
                'correlationId' => $correlationId,
                'provider' => 'brevo',
                'httpStatus' => $httpStatus,
                'errorCode' => $errCode,
                'errorCategory' => $category,
                'deliveryState' => 'failed',
            ]);
            return [
                'channel' => 'email',
                'provider' => 'brevo',
                'status' => 'failed',
                'deliveryState' => 'failed',
                'httpStatus' => $httpStatus,
                'errorCode' => $errCode,
                'errorCategory' => $category,
                'correlationId' => $correlationId,
                'error' => (string)($data['message'] ?? $resp['error'] ?? ('Brevo HTTP ' . $httpStatus)),
            ];
        }

        $messageId = !empty($data['messageId']) ? (string)$data['messageId'] : null;
        if ($messageId === null) {
            Logger::log('warn', 'Brevo returned 2xx without messageId', [
                'correlationId' => $correlationId,
                'provider' => 'brevo',
                'httpStatus' => $httpStatus,
                'deliveryState' => 'unknown',
            ]);
            return [
                'channel' => 'email',
                'provider' => 'brevo',
                'status' => 'accepted',
                'deliveryState' => 'unknown',
                'httpStatus' => $httpStatus,
                'correlationId' => $correlationId,
                'messageId' => null,
            ];
        }

        Logger::log('info', 'Brevo accepted OTP email for delivery', [
            'correlationId' => $correlationId,
            'provider' => 'brevo',
            'httpStatus' => $httpStatus,
            'deliveryState' => 'accepted',
        ]);

        return [
            'channel' => 'email',
            'provider' => 'brevo',
            'status' => 'accepted',
            'deliveryState' => 'accepted',
            'httpStatus' => $httpStatus,
            'correlationId' => $correlationId,
            'messageId' => $messageId,
        ];
    }
}
