<?php
declare(strict_types=1);

/**
 * Health, Stats, Announcements, Payments/Webhook, Documents, and Admin Controller.
 */
final class PlatformController
{
    public static function health(): mixed
    {
        return Response::json([
            'success' => true,
            'status' => 'ok',
            'runtime' => 'php-' . PHP_VERSION,
            'timestamp' => gmdate('c'),
        ]);
    }

    public static function publicStats(): mixed
    {
        $colleges = Database::get('SELECT COUNT(*) AS count FROM colleges');
        $cutoffs = Database::get("SELECT COUNT(*) AS count FROM cutoff_records WHERE status IS NULL OR status = 'published'");
        $opps = Database::get('SELECT COUNT(*) AS count FROM opportunities WHERE (is_active IS NULL OR is_active = 1)');
        $auths = Database::get('SELECT COUNT(*) AS count FROM counselling_authorities');
        $seniors = Database::get("SELECT COUNT(*) AS count FROM seniors WHERE verification_status = 'verified' OR verification_status IS NULL");
        return Response::json([
            'success' => true,
            'stats' => [
                'colleges' => (int)($colleges['count'] ?? 0),
                'cutoffs' => (int)($cutoffs['count'] ?? 0),
                'activeCompetitions' => (int)($opps['count'] ?? 0),
                'authorities' => (int)($auths['count'] ?? 0),
                'seniors' => (int)($seniors['count'] ?? 0),
            ],
        ]);
    }

    public static function announcements(): mixed
    {
        $rows = Database::all('SELECT * FROM official_announcements ORDER BY id DESC LIMIT 30');
        return Response::json(['success' => true, 'announcements' => $rows]);
    }

    public static function verifyRazorpaySignature(string $orderId, string $paymentId, string $signature): bool
    {
        $provider = strtolower((string)Env::get('PAYMENT_PROVIDER', 'mock'));
        if ($provider === 'mock') {
            return true;
        }
        $secret = (string)Env::get('PAYMENT_KEY_SECRET', '');
        if ($secret === '' || $paymentId === '' || $signature === '') {
            return false;
        }
        $expected = hash_hmac('sha256', "{$orderId}|{$paymentId}", $secret);
        return hash_equals($expected, $signature);
    }

    public static function paymentWebhook(array $headers, string $rawBody): mixed
    {
        $sig = (string)($headers['x-razorpay-signature'] ?? '');
        if ($sig === '') {
            return Response::error('Missing webhook signature.', 401);
        }
        $secret = (string)Env::get('PAYMENT_WEBHOOK_SECRET', 'dev-webhook-secret');
        $expected = hash_hmac('sha256', $rawBody, $secret);
        if (!hash_equals($expected, $sig)) {
            return Response::error('Invalid webhook signature.', 401);
        }
        return Response::json(['success' => true, 'received' => true]);
    }

    public static function paymentHistory(array $authContext, array $query): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin'], true);
        $email = ($isAdmin && !empty($query['email'])) ? (string)$query['email'] : $user['email'];
        $rows = Database::all('SELECT * FROM payments WHERE student_email = ? ORDER BY id DESC', [$email]);
        return Response::json(['success' => true, 'payments' => $rows]);
    }

    public static function verifyServicePurchase(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $orderId = (string)($body['order_id'] ?? $body['purchase_id'] ?? '');
        if ($orderId === '') {
            return Response::error('order_id or purchase_id is required', 400);
        }
        $purchase = Database::get('SELECT * FROM service_purchases WHERE order_id = ? OR id = ?', [$orderId, ctype_digit($orderId) ? (int)$orderId : -1]);
        if (!$purchase) {
            return Response::error('Purchase record not found', 404);
        }
        if ($purchase['student_email'] !== $user['email'] && !in_array($user['role'] ?? '', ['admin', 'super_admin'], true)) {
            return Response::error('Unauthorized to verify this order', 403);
        }
        $paymentId = (string)($body['razorpay_payment_id'] ?? $body['gateway_payment_id'] ?? '');
        $signature = (string)($body['razorpay_signature'] ?? $body['signature'] ?? '');
        $gatewayOrderId = (string)($body['razorpay_order_id'] ?? $purchase['order_id']);
        if (!self::verifyRazorpaySignature($gatewayOrderId, $paymentId, $signature)) {
            return Response::error('Invalid payment signature verification.', 400);
        }
        $ref = $paymentId !== '' ? $paymentId : ('pay_' . time());
        Database::run("UPDATE service_purchases SET payment_status = 'Payment Successful', payment_gateway_ref = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$ref, $purchase['id']]);
        return Response::json(['success' => true, 'payment_ref' => $ref]);
    }

    public static function adminMonitoring(array $authContext): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin']);
        $users = Database::get('SELECT COUNT(*) AS count FROM users');
        $opps = Database::get('SELECT COUNT(*) AS count FROM opportunities');
        return Response::json([
            'success' => true,
            'monitoring' => [
                'users' => (int)($users['count'] ?? 0),
                'opportunities' => (int)($opps['count'] ?? 0),
                'phpVersion' => PHP_VERSION,
                'dbDriver' => Database::driver(),
            ],
        ]);
    }
}
