<?php
declare(strict_types=1);

/**
 * Brevo Email-Only OTP Delivery Service (PHP 8.2).
 */
final class OtpDeliveryService
{
    public static function sendEmailOtp(string $toEmail, string $fullName, string $otp, string $purpose = 'Registration'): array
    {
        if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
            return ['channel' => 'email', 'provider' => 'brevo', 'status' => 'failed', 'error' => 'Invalid recipient email address.'];
        }

        $provider = strtolower((string)Env::get('EMAIL_PROVIDER', Env::get('BREVO_API_KEY') ? 'brevo' : 'mock'));
        $env = strtolower((string)Env::get('NODE_ENV', Env::get('APP_ENV', 'development')));

        if ($provider === 'mock') {
            if ($env === 'production') {
                return ['channel' => 'email', 'provider' => 'brevo', 'status' => 'failed', 'error' => 'Mock email delivery is disabled in production.'];
            }
            return ['channel' => 'email', 'provider' => 'mock', 'status' => 'mocked', 'messageId' => 'mock_php_' . time()];
        }

        $apiKey = (string)Env::get('BREVO_API_KEY', '');
        $fromEmail = (string)Env::get('EMAIL_FROM_ADDRESS', '');
        $fromName = (string)Env::get('EMAIL_FROM_NAME', 'MyCollegio');

        if ($apiKey === '' || !filter_var($fromEmail, FILTER_VALIDATE_EMAIL)) {
            return ['channel' => 'email', 'provider' => 'brevo', 'status' => 'failed', 'error' => 'Missing BREVO_API_KEY or valid EMAIL_FROM_ADDRESS.'];
        }

        $payload = json_encode([
            'sender' => ['name' => $fromName, 'email' => $fromEmail],
            'to' => [['email' => $toEmail, 'name' => $fullName ?: $toEmail]],
            'subject' => "MyCollegio {$purpose} Verification Code: {$otp}",
            'htmlContent' => '<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;">'
                . '<h2 style="color:#082447;">MyCollegio Verification</h2>'
                . '<p>Your 6-digit verification code is:</p>'
                . '<div style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#082447;margin:16px 0;">' . htmlspecialchars($otp, ENT_QUOTES, 'UTF-8') . '</div>'
                . '<p style="color:#64748b;font-size:13px;">This code expires in 10 minutes. Never share it with anyone.</p>'
                . '</div>',
        ], JSON_UNESCAPED_SLASHES);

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

        $data = json_decode($resp['body'], true) ?: [];
        if (!$resp['ok']) {
            return [
                'channel' => 'email',
                'provider' => 'brevo',
                'status' => 'failed',
                'error' => $data['message'] ?? $resp['error'] ?? ('Brevo HTTP ' . $resp['status']),
            ];
        }

        return [
            'channel' => 'email',
            'provider' => 'brevo',
            'status' => 'accepted',
            'messageId' => $data['messageId'] ?? null,
        ];
    }
}
