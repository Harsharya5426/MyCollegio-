<?php
declare(strict_types=1);

/**
 * Payments, Coupons, Referrals & Counselling Services Purchase Controller (PHP 8.2).
 */
final class PaymentsController
{
    public static function validateCoupon(array $body): mixed
    {
        $code = strtoupper(trim((string)($body['coupon_code'] ?? $body['code'] ?? '')));
        $amount = (int)($body['amount'] ?? 0);
        if ($code === '') {
            return Response::error('Coupon code is required.', 400);
        }
        $coupon = Database::get('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1', [$code]);
        if (!$coupon) {
            return Response::error('Invalid or expired coupon code.', 404);
        }
        if (!empty($coupon['valid_until']) && strtotime((string)$coupon['valid_until'] . ' 23:59:59 UTC') < time()) {
            return Response::error('This coupon has expired.', 400);
        }
        $usageLimit = isset($coupon['usage_limit']) ? (int)$coupon['usage_limit'] : 0;
        if ($usageLimit > 0 && (int)$coupon['used_count'] >= $usageLimit) {
            return Response::error('Coupon usage limit reached.', 400);
        }
        if ($amount > 0 && $amount < (int)$coupon['min_order_amount']) {
            return Response::error('Minimum order amount of ₹' . (int)$coupon['min_order_amount'] . ' required.', 400);
        }

        $discount = 0;
        if ($amount > 0) {
            if (($coupon['discount_type'] ?? 'percent') === 'percent') {
                $discount = (int)floor(($amount * (int)$coupon['discount_value']) / 100);
                if (!empty($coupon['max_discount'])) {
                    $discount = min($discount, (int)$coupon['max_discount']);
                }
            } else {
                $discount = min($amount, (int)$coupon['discount_value']);
            }
        }
        return Response::json([
            'success' => true,
            'coupon' => $coupon,
            'discountAmount' => $discount,
            'netAmount' => max(0, $amount - $discount),
        ]);
    }

    public static function createOrder(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $itemType = Security::sanitizeText($body['item_type'] ?? 'counselling_service', 60) ?: 'counselling_service';
        $itemRefId = Security::sanitizeText((string)($body['item_ref_id'] ?? $body['service_id'] ?? ''), 80);
        $couponCode = strtoupper(trim((string)($body['coupon_code'] ?? '')));
        $idemKey = trim((string)($body['idempotency_key'] ?? ''));

        if ($idemKey !== '') {
            $existing = Database::get('SELECT * FROM payments WHERE idempotency_key = ? AND student_email = ?', [$idemKey, $user['email']]);
            if ($existing) {
                return Response::json(['success' => true, 'order' => $existing, 'idempotent' => true]);
            }
        }

        $grossAmount = max(0, (int)($body['amount'] ?? 0));
        if ($itemRefId !== '' && ctype_digit($itemRefId) && $itemType === 'counselling_service') {
            $svc = Database::get('SELECT price FROM counselling_services WHERE id = ? AND is_active = 1', [(int)$itemRefId]);
            if ($svc) {
                $grossAmount = (int)$svc['price'];
            }
        }
        if ($grossAmount <= 0) {
            return Response::error('Valid positive order amount is required.', 400);
        }

        $discount = 0;
        if ($couponCode !== '') {
            $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';
            try {
                $c = Database::transaction(static function () use ($couponCode, $grossAmount, $user, $forUpdate): array {
                    $row = Database::get("SELECT * FROM coupons WHERE UPPER(code) = ?{$forUpdate}", [$couponCode]);
                    if (!$row || (int)($row['is_active'] ?? 0) !== 1) {
                        throw new InvalidArgumentException('Invalid or disabled coupon code.');
                    }
                    if (!empty($row['valid_until']) && strtotime((string)$row['valid_until'] . ' 23:59:59 UTC') < time()) {
                        throw new InvalidArgumentException('This coupon has expired.');
                    }
                    $limit = isset($row['usage_limit']) ? (int)$row['usage_limit'] : 0;
                    if ($limit > 0 && (int)$row['used_count'] >= $limit) {
                        throw new InvalidArgumentException('Coupon usage limit reached.');
                    }
                    if ($grossAmount < (int)($row['min_order_amount'] ?? 0)) {
                        throw new InvalidArgumentException('Minimum order amount not met for this coupon.');
                    }
                    $perUserLimit = isset($row['per_user_limit']) ? (int)$row['per_user_limit'] : 0;
                    if ($perUserLimit > 0) {
                        $userUses = Database::get(
                            "SELECT COUNT(*) AS cnt FROM payments WHERE student_email = ? AND UPPER(coupon_code) = ? AND status = 'captured'",
                            [$user['email'], $couponCode]
                        );
                        if ((int)($userUses['cnt'] ?? 0) >= $perUserLimit) {
                            throw new InvalidArgumentException('Per-user coupon redemption limit reached.');
                        }
                    }
                    return $row;
                });
            } catch (InvalidArgumentException $e) {
                return Response::error($e->getMessage(), 400);
            }

            $discount = ($c['discount_type'] ?? 'percent') === 'percent'
                ? (int)floor(($grossAmount * (int)$c['discount_value']) / 100)
                : min($grossAmount, (int)$c['discount_value']);
            if (!empty($c['max_discount'])) {
                $discount = min($discount, (int)$c['max_discount']);
            }
        }
        $netAmount = max(1, $grossAmount - $discount);
        $provider = strtolower((string)Env::get('PAYMENT_PROVIDER', 'mock'));
        $orderId = 'order_' . bin2hex(random_bytes(8));

        if ($provider !== 'mock') {
            $keyId = (string)Env::get('PAYMENT_KEY_ID', '');
            $keySecret = (string)Env::get('PAYMENT_KEY_SECRET', '');
            $payload = json_encode(['amount' => $netAmount * 100, 'currency' => 'INR', 'receipt' => $orderId]);
            $resp = HttpClient::request('POST', 'https://api.razorpay.com/v1/orders', [
                'Authorization' => 'Basic ' . base64_encode("{$keyId}:{$keySecret}"),
                'Content-Type' => 'application/json',
            ], $payload ?: '{}', 12, ['api.razorpay.com']);
            if (!$resp['ok']) {
                return Response::error('Failed to create Razorpay order.', 502);
            }
            $rzp = json_decode($resp['body'], true);
            if (!empty($rzp['id'])) {
                $orderId = (string)$rzp['id'];
            }
        }

        try {
            Database::run(
                "INSERT INTO payments (order_id, idempotency_key, gateway, student_email, item_type, item_ref_id, gross_amount, discount_amount, net_amount, coupon_code, currency, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'created')",
                [$orderId, $idemKey !== '' ? $idemKey : null, $provider, $user['email'], $itemType, $itemRefId ?: null, $grossAmount, $discount, $netAmount, $couponCode ?: null]
            );
        } catch (PDOException $e) {
            if ($idemKey !== '') {
                $existing = Database::get('SELECT * FROM payments WHERE idempotency_key = ? AND student_email = ?', [$idemKey, $user['email']]);
                if ($existing) {
                    return Response::json(['success' => true, 'order' => $existing, 'idempotent' => true]);
                }
            }
            throw $e;
        }
        $order = Database::get('SELECT * FROM payments WHERE order_id = ?', [$orderId]);
        return Response::json(['success' => true, 'order' => $order, 'keyId' => Env::get('PAYMENT_KEY_ID', '')], 201);
    }

    /**
     * Atomically captures an order and redeems any attached coupon under InnoDB row locks.
     * Prevents concurrent requests or duplicate callbacks from exceeding usage_limit.
     */
    public static function captureOrderAtomic(string $orderId, string $paymentRef): array
    {
        $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';
        return Database::transaction(static function () use ($orderId, $paymentRef, $forUpdate): array {
            $payment = Database::get("SELECT * FROM payments WHERE order_id = ?{$forUpdate}", [$orderId]);
            if (!$payment) {
                return ['found' => false, 'changed' => false, 'payment' => null];
            }
            if (in_array(strtolower((string)$payment['status']), ['captured', 'refunded'], true)) {
                return ['found' => true, 'changed' => false, 'payment' => $payment];
            }

            $upd = Database::run(
                "UPDATE payments SET status = 'captured', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status NOT IN ('captured', 'refunded')",
                [$paymentRef, $payment['id']]
            );
            if ($upd['changes'] !== 1) {
                $fresh = Database::get('SELECT * FROM payments WHERE id = ?', [$payment['id']]);
                return ['found' => true, 'changed' => false, 'payment' => $fresh];
            }

            if (!empty($payment['coupon_code'])) {
                $code = strtoupper((string)$payment['coupon_code']);
                $coupon = Database::get("SELECT * FROM coupons WHERE UPPER(code) = ?{$forUpdate}", [$code]);
                if (!$coupon || (int)($coupon['is_active'] ?? 0) !== 1) {
                    throw new RuntimeException('Coupon is inactive or unavailable.');
                }
                if (!empty($coupon['valid_until']) && strtotime((string)$coupon['valid_until'] . ' 23:59:59 UTC') < time()) {
                    throw new RuntimeException('Coupon expired before payment capture.');
                }
                $cUpd = Database::run(
                    'UPDATE coupons SET used_count = used_count + 1 WHERE id = ? AND is_active = 1 AND (usage_limit IS NULL OR usage_limit <= 0 OR used_count < usage_limit)',
                    [$coupon['id']]
                );
                if ($cUpd['changes'] !== 1) {
                    throw new RuntimeException('Coupon usage limit exhausted during concurrent checkout.');
                }
            }

            $fresh = Database::get('SELECT * FROM payments WHERE id = ?', [$payment['id']]);
            return ['found' => true, 'changed' => true, 'payment' => $fresh];
        });
    }

    public static function verifyPayment(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $orderId = trim((string)($body['razorpay_order_id'] ?? $body['order_id'] ?? ''));
        $paymentId = trim((string)($body['razorpay_payment_id'] ?? $body['payment_id'] ?? ''));
        $signature = trim((string)($body['razorpay_signature'] ?? $body['signature'] ?? ''));
        if ($orderId === '') {
            return Response::error('order_id is required.', 400);
        }
        $payment = Database::get('SELECT * FROM payments WHERE order_id = ?', [$orderId]);
        if (!$payment) {
            return Response::error('Order not found.', 404);
        }
        if ($payment['student_email'] !== $user['email'] && !in_array($user['role'] ?? '', ['admin', 'super_admin'], true)) {
            return Response::error('Forbidden: cannot verify another user order.', 403);
        }
        if (!PlatformController::verifyRazorpaySignature($orderId, $paymentId, $signature)) {
            return Response::error('Invalid payment signature.', 400);
        }
        $ref = $paymentId !== '' ? $paymentId : ('pay_' . bin2hex(random_bytes(6)));
        try {
            $res = self::captureOrderAtomic($orderId, $ref);
        } catch (RuntimeException $e) {
            return Response::error($e->getMessage(), 409);
        }
        return Response::json(['success' => true, 'payment' => $res['payment'], 'idempotent' => !$res['changed']]);
    }

    public static function refundPayment(array $authContext, int $id, array $body): mixed
    {
        $admin = AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin']);
        $payment = Database::get('SELECT * FROM payments WHERE id = ?', [$id]);
        if (!$payment) {
            return Response::error('Payment record not found.', 404);
        }
        if (($payment['status'] ?? '') !== 'captured') {
            return Response::error('Only captured payments can be refunded.', 400);
        }
        $refundAmount = isset($body['refund_amount']) ? (int)$body['refund_amount'] : (int)$payment['net_amount'];
        $reason = Security::sanitizeText($body['reason'] ?? 'Admin refund', 300);
        if ($refundAmount <= 0 || $refundAmount > (int)$payment['net_amount']) {
            return Response::error('Invalid refund amount.', 400);
        }
        Database::run("UPDATE payments SET status = 'refunded', refund_amount = ?, refund_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$refundAmount, $reason, $id]);
        $updated = Database::get('SELECT * FROM payments WHERE id = ?', [$id]);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'payment.refunded', 'payment', (string)$id, 'success', ['refundAmount' => $refundAmount]);
        return Response::json(['success' => true, 'payment' => $updated]);
    }

    public static function myReferrals(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $refs = Database::all('SELECT * FROM referrals WHERE referrer_email = ? ORDER BY id DESC', [$user['email']]);
        return Response::json(['success' => true, 'referral_code' => $user['referral_code'] ?? null, 'referrals' => $refs]);
    }

    public static function listServices(): mixed
    {
        $rows = Database::all('SELECT * FROM counselling_services WHERE is_active = 1 ORDER BY id ASC');
        return Response::json(['success' => true, 'services' => $rows]);
    }

    public static function serviceDetail(int $id): mixed
    {
        $row = Database::get('SELECT * FROM counselling_services WHERE id = ?', [$id]);
        if (!$row) {
            return Response::error('Counselling service not found.', 404);
        }
        return Response::json(['success' => true, 'service' => $row]);
    }

    public static function initiateServicePurchase(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $serviceId = (int)($body['service_id'] ?? 0);
        $svc = Database::get('SELECT * FROM counselling_services WHERE id = ? AND is_active = 1', [$serviceId]);
        if (!$svc) {
            return Response::error('Counselling service not found.', 404);
        }
        $orderId = 'svc_' . bin2hex(random_bytes(8));
        $name = Security::sanitizeText($body['student_name'] ?? $user['name'] ?? 'Student', 120);
        $phone = Security::sanitizeText($body['student_phone'] ?? $user['phone'] ?? '9999999999', 20);
        $notes = Security::sanitizeText($body['student_notes'] ?? '', 500);
        $amount = (int)$svc['price'];

        Database::transaction(static function () use ($orderId, $serviceId, $name, $user, $phone, $amount, $notes): void {
            Database::run(
                "INSERT INTO service_purchases (order_id, service_id, student_name, student_email, student_phone, amount_paid, payment_status, order_status, student_notes) VALUES (?, ?, ?, ?, ?, ?, 'Pending Payment', 'Request Submitted', ?)",
                [$orderId, $serviceId, $name, $user['email'], $phone, $amount, $notes]
            );
            Database::run(
                "INSERT INTO payments (order_id, gateway, student_email, item_type, item_ref_id, gross_amount, net_amount, status) VALUES (?, ?, ?, 'counselling_service', ?, ?, ?, 'created')",
                [$orderId, strtolower((string)Env::get('PAYMENT_PROVIDER', 'mock')), $user['email'], (string)$serviceId, $amount, $amount]
            );
        });
        $purchase = Database::get('SELECT * FROM service_purchases WHERE order_id = ?', [$orderId]);
        return Response::json(['success' => true, 'purchase' => $purchase, 'order_id' => $orderId, 'amount' => $amount], 201);
    }

    public static function myServicePurchases(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all(
            'SELECT sp.*, cs.title AS service_title, cs.category AS service_category FROM service_purchases sp JOIN counselling_services cs ON sp.service_id = cs.id WHERE sp.student_email = ? ORDER BY sp.id DESC',
            [$user['email']]
        );
        return Response::json(['success' => true, 'purchases' => $rows]);
    }

    public static function adminPurchases(array $authContext): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin']);
        $rows = Database::all('SELECT sp.*, cs.title AS service_title FROM service_purchases sp LEFT JOIN counselling_services cs ON sp.service_id = cs.id ORDER BY sp.id DESC LIMIT 100');
        return Response::json(['success' => true, 'purchases' => $rows]);
    }

    public static function adminAssignPurchase(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin']);
        Database::run(
            'UPDATE service_purchases SET assigned_counsellor_id = ?, assigned_counsellor_name = ?, assigned_counsellor_email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [$body['counsellor_id'] ?? null, $body['counsellor_name'] ?? '', $body['counsellor_email'] ?? '', $id]
        );
        return Response::json(['success' => true, 'message' => 'Counsellor assigned.']);
    }

    public static function adminPurchaseStatus(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin']);
        $status = Security::sanitizeText($body['order_status'] ?? 'In Progress', 60);
        Database::run('UPDATE service_purchases SET order_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$status, $id]);
        return Response::json(['success' => true, 'message' => 'Purchase status updated.']);
    }
}
