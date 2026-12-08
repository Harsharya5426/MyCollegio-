<?php
declare(strict_types=1);

/**
 * Payments, Coupons, Referrals & Counselling Services Purchase Controller (PHP 8.2).
 */
final class PaymentsController
{
    private static function nowUtc(): string
    {
        return gmdate('Y-m-d H:i:s');
    }

    public static function reservationTtlSeconds(): int
    {
        $ttl = (int)Env::get('COUPON_RESERVATION_TTL_SECONDS', '900');
        return max(1, $ttl);
    }

    /**
     * Expires stale active reservations whose TTL has elapsed.
     * Never modifies redeemed, released, or refunded reservations.
     */
    public static function expireStaleReservations(?int $couponId = null, ?string $excludeOrderId = null): int
    {
        $now = self::nowUtc();
        $sql = "UPDATE coupon_reservations SET status = 'expired', released_at = COALESCE(released_at, ?), release_reason = COALESCE(release_reason, 'Reservation TTL expired'), updated_at = ? WHERE status = 'reserved' AND expires_at <= ?";
        $params = [$now, $now, $now];
        if ($couponId !== null) {
            $sql .= ' AND coupon_id = ?';
            $params[] = $couponId;
        }
        if ($excludeOrderId !== null && $excludeOrderId !== '') {
            $sql .= ' AND order_id != ?';
            $params[] = $excludeOrderId;
        }
        $res = Database::run($sql, $params);
        return (int)$res['changes'];
    }

    public static function validateCoupon(array $body, array $authContext = []): mixed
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
        self::expireStaleReservations((int)$coupon['id']);
        $now = self::nowUtc();
        $usageLimit = isset($coupon['usage_limit']) ? (int)$coupon['usage_limit'] : 0;
        if ($usageLimit > 0) {
            $activeRes = Database::get(
                "SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_id = ? AND status = 'reserved' AND expires_at > ?",
                [$coupon['id'], $now]
            );
            $effectiveUsed = (int)$coupon['used_count'] + (int)($activeRes['cnt'] ?? 0);
            if ($effectiveUsed >= $usageLimit) {
                return Response::error('Coupon usage limit reached.', 400);
            }
        }
        $perUserLimit = isset($coupon['per_user_limit']) ? (int)$coupon['per_user_limit'] : 0;
        $userEmail = (string)($authContext['user']['email'] ?? '');
        if ($perUserLimit > 0 && $userEmail !== '') {
            $userRes = Database::get(
                "SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_id = ? AND LOWER(student_email) = LOWER(?) AND (status = 'redeemed' OR (status = 'reserved' AND expires_at > ?))",
                [$coupon['id'], $userEmail, $now]
            );
            $legacyCaptured = Database::get(
                "SELECT COUNT(*) AS cnt FROM payments p WHERE LOWER(p.student_email) = LOWER(?) AND UPPER(p.coupon_code) = ? AND p.status = 'captured' AND NOT EXISTS (SELECT 1 FROM coupon_reservations cr WHERE cr.order_id = p.order_id)",
                [$userEmail, $code]
            );
            if (((int)($userRes['cnt'] ?? 0) + (int)($legacyCaptured['cnt'] ?? 0)) >= $perUserLimit) {
                return Response::error('Per-user coupon redemption limit reached.', 400);
            }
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

    /**
     * Resolves authoritative server-side gross price for supported item types.
     * Never trusts client-supplied amounts for payable catalog items.
     */
    private static function resolveAuthoritativeAmount(string $itemType, string $itemRefId, array $body): int
    {
        if (isset($body['amount'])) {
            if (!is_numeric($body['amount'])) {
                throw new InvalidArgumentException('Malformed order amount.');
            }
            $clientAmt = (int)$body['amount'];
            if ($clientAmt <= 0 || $clientAmt > 10000000) {
                throw new InvalidArgumentException('Order amount must be a positive integer within allowed limits.');
            }
        }

        if ($itemType === 'counselling_service') {
            if ($itemRefId === '' || !ctype_digit($itemRefId)) {
                throw new InvalidArgumentException('Valid counselling_service item_ref_id is required.');
            }
            $svc = Database::get('SELECT price FROM counselling_services WHERE id = ? AND is_active = 1', [(int)$itemRefId]);
            if (!$svc || (int)$svc['price'] <= 0) {
                throw new InvalidArgumentException('Counselling service not found or inactive.');
            }
            return (int)$svc['price'];
        }

        if ($itemType === 'senior_session') {
            if ($itemRefId === '' || !ctype_digit($itemRefId)) {
                throw new InvalidArgumentException('Valid senior_session item_ref_id is required.');
            }
            $senior = Database::get("SELECT session_price FROM seniors WHERE id = ? AND (status = 'approved' OR status = 'active' OR is_verified = 1)", [(int)$itemRefId]);
            if (!$senior || (int)($senior['session_price'] ?? 0) <= 0) {
                throw new InvalidArgumentException('Senior mentor session not found or unavailable.');
            }
            return (int)$senior['session_price'];
        }

        if ($itemType === 'premium_videos') {
            $price = (int)Env::get('SENIOR_INSIDER_PRICE', '499');
            return max(1, $price);
        }

        throw new InvalidArgumentException('Unsupported item_type.');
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

        try {
            $grossAmount = self::resolveAuthoritativeAmount($itemType, $itemRefId, $body);
        } catch (InvalidArgumentException $e) {
            return Response::error($e->getMessage(), 400);
        }

        $provider = strtolower((string)Env::get('PAYMENT_PROVIDER', 'mock'));
        $tempOrderId = 'order_' . bin2hex(random_bytes(8));
        $now = self::nowUtc();
        $expiresAt = gmdate('Y-m-d H:i:s', time() + self::reservationTtlSeconds());
        $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';

        // Transaction #1: Atomically validate coupon, reserve global & per-user capacity, and persist order BEFORE external HTTP.
        try {
            $created = Database::transaction(static function () use (
                $couponCode,
                $grossAmount,
                $user,
                $itemType,
                $itemRefId,
                $idemKey,
                $provider,
                $tempOrderId,
                $now,
                $expiresAt,
                $forUpdate
            ): array {
                if ($idemKey !== '') {
                    $existing = Database::get('SELECT * FROM payments WHERE idempotency_key = ? AND student_email = ?', [$idemKey, $user['email']]);
                    if ($existing) {
                        return ['idempotent' => true, 'order' => $existing];
                    }
                }

                $discount = 0;
                $couponRow = null;
                if ($couponCode !== '') {
                    $couponRow = Database::get("SELECT * FROM coupons WHERE UPPER(code) = ?{$forUpdate}", [$couponCode]);
                    if (!$couponRow || (int)($couponRow['is_active'] ?? 0) !== 1) {
                        throw new InvalidArgumentException('Invalid or disabled coupon code.');
                    }
                    if (!empty($couponRow['valid_until']) && strtotime((string)$couponRow['valid_until'] . ' 23:59:59 UTC') < time()) {
                        throw new InvalidArgumentException('This coupon has expired.');
                    }
                    if ($grossAmount < (int)($couponRow['min_order_amount'] ?? 0)) {
                        throw new InvalidArgumentException('Minimum order amount not met for this coupon.');
                    }

                    self::expireStaleReservations((int)$couponRow['id']);

                    $limit = isset($couponRow['usage_limit']) ? (int)$couponRow['usage_limit'] : 0;
                    if ($limit > 0) {
                        $activeRes = Database::get(
                            "SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_id = ? AND status = 'reserved' AND expires_at > ?",
                            [$couponRow['id'], $now]
                        );
                        $effectiveGlobal = (int)$couponRow['used_count'] + (int)($activeRes['cnt'] ?? 0);
                        if ($effectiveGlobal >= $limit) {
                            throw new InvalidArgumentException('Coupon usage limit reached.');
                        }
                    }

                    $perUserLimit = isset($couponRow['per_user_limit']) ? (int)$couponRow['per_user_limit'] : 0;
                    if ($perUserLimit > 0) {
                        $userRes = Database::get(
                            "SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_id = ? AND LOWER(student_email) = LOWER(?) AND (status = 'redeemed' OR (status = 'reserved' AND expires_at > ?))",
                            [$couponRow['id'], $user['email'], $now]
                        );
                        $legacyCaptured = Database::get(
                            "SELECT COUNT(*) AS cnt FROM payments p WHERE LOWER(p.student_email) = LOWER(?) AND UPPER(p.coupon_code) = ? AND p.status = 'captured' AND NOT EXISTS (SELECT 1 FROM coupon_reservations cr WHERE cr.order_id = p.order_id)",
                            [$user['email'], $couponCode]
                        );
                        $effectiveUser = (int)($userRes['cnt'] ?? 0) + (int)($legacyCaptured['cnt'] ?? 0);
                        if ($effectiveUser >= $perUserLimit) {
                            throw new InvalidArgumentException('Per-user coupon redemption limit reached.');
                        }
                    }

                    $discount = ($couponRow['discount_type'] ?? 'percent') === 'percent'
                        ? (int)floor(($grossAmount * (int)$couponRow['discount_value']) / 100)
                        : min($grossAmount, (int)$couponRow['discount_value']);
                    if (!empty($couponRow['max_discount'])) {
                        $discount = min($discount, (int)$couponRow['max_discount']);
                    }
                }

                $netAmount = max(1, $grossAmount - $discount);
                Database::run(
                    "INSERT INTO payments (order_id, idempotency_key, gateway, student_email, item_type, item_ref_id, gross_amount, discount_amount, net_amount, coupon_code, currency, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'created')",
                    [$tempOrderId, $idemKey !== '' ? $idemKey : null, $provider, $user['email'], $itemType, $itemRefId ?: null, $grossAmount, $discount, $netAmount, $couponCode ?: null]
                );

                if ($couponRow !== null) {
                    Database::run(
                        "INSERT INTO coupon_reservations (coupon_id, coupon_code, student_email, order_id, idempotency_key, status, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'reserved', ?, ?, ?)",
                        [$couponRow['id'], $couponCode, $user['email'], $tempOrderId, $idemKey !== '' ? $idemKey : null, $expiresAt, $now, $now]
                    );
                }

                $order = Database::get('SELECT * FROM payments WHERE order_id = ?', [$tempOrderId]);
                return ['idempotent' => false, 'order' => $order];
            });
        } catch (InvalidArgumentException $e) {
            return Response::error($e->getMessage(), 400);
        } catch (PDOException $e) {
            if ($idemKey !== '') {
                $existing = Database::get('SELECT * FROM payments WHERE idempotency_key = ? AND student_email = ?', [$idemKey, $user['email']]);
                if ($existing) {
                    return Response::json(['success' => true, 'order' => $existing, 'idempotent' => true]);
                }
            }
            throw $e;
        }

        if (!empty($created['idempotent'])) {
            return Response::json(['success' => true, 'order' => $created['order'], 'idempotent' => true]);
        }

        $order = $created['order'];
        $finalOrderId = (string)$order['order_id'];
        $netAmount = (int)$order['net_amount'];

        // External Razorpay call runs strictly OUTSIDE any database transaction.
        if ($provider !== 'mock') {
            $keyId = (string)Env::get('PAYMENT_KEY_ID', '');
            $keySecret = (string)Env::get('PAYMENT_KEY_SECRET', '');
            $payload = json_encode(['amount' => $netAmount * 100, 'currency' => 'INR', 'receipt' => $finalOrderId]);
            $resp = HttpClient::request('POST', 'https://api.razorpay.com/v1/orders', [
                'Authorization' => 'Basic ' . base64_encode("{$keyId}:{$keySecret}"),
                'Content-Type' => 'application/json',
            ], $payload ?: '{}', 12, ['api.razorpay.com']);

            if (!$resp['ok']) {
                self::releaseOrderReservation($finalOrderId, 'failed', '', 'Gateway order creation failed');
                return Response::error('Failed to create Razorpay order.', 502);
            }
            $rzp = json_decode($resp['body'], true);
            if (!empty($rzp['id']) && (string)$rzp['id'] !== $finalOrderId) {
                $gatewayOrderId = (string)$rzp['id'];
                Database::transaction(static function () use ($finalOrderId, $gatewayOrderId, $now): void {
                    Database::run('UPDATE payments SET order_id = ?, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?', [$gatewayOrderId, $finalOrderId]);
                    Database::run('UPDATE coupon_reservations SET order_id = ?, updated_at = ? WHERE order_id = ?', [$gatewayOrderId, $now, $finalOrderId]);
                });
                $finalOrderId = $gatewayOrderId;
                $order = Database::get('SELECT * FROM payments WHERE order_id = ?', [$finalOrderId]);
            }
        }

        return Response::json(['success' => true, 'order' => $order, 'keyId' => Env::get('PAYMENT_KEY_ID', '')], 201);
    }

    /**
     * Releases an uncaptured coupon reservation on failure or cancellation.
     * Never releases reservations belonging to already captured/refunded payments.
     */
    public static function releaseOrderReservation(
        string $orderId,
        string $paymentStatus = 'failed',
        string $paymentRef = '',
        string $reason = 'Payment failed or cancelled'
    ): array {
        $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';
        $now = self::nowUtc();
        return Database::transaction(static function () use ($orderId, $paymentStatus, $paymentRef, $reason, $forUpdate, $now): array {
            $payment = Database::get("SELECT * FROM payments WHERE order_id = ?{$forUpdate}", [$orderId]);
            if (!$payment) {
                return ['found' => false, 'changed' => false, 'payment' => null];
            }
            $curStatus = strtolower((string)($payment['status'] ?? ''));
            if (in_array($curStatus, ['captured', 'refunded', 'reconciliation_required'], true)) {
                return ['found' => true, 'changed' => false, 'payment' => $payment];
            }

            $changed = false;
            if ($curStatus === 'created') {
                Database::run(
                    'UPDATE payments SET status = ?, gateway_payment_id = COALESCE(NULLIF(?, \'\'), gateway_payment_id), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = \'created\'',
                    [$paymentStatus, $paymentRef, $payment['id']]
                );
                $changed = true;
            }
            $resUpd = Database::run(
                "UPDATE coupon_reservations SET status = 'released', released_at = ?, release_reason = ?, updated_at = ? WHERE order_id = ? AND status = 'reserved'",
                [$now, $reason, $now, $orderId]
            );
            if ($resUpd['changes'] > 0) {
                $changed = true;
            }

            $fresh = Database::get('SELECT * FROM payments WHERE id = ?', [$payment['id']]);
            return ['found' => true, 'changed' => $changed, 'payment' => $fresh];
        });
    }

    public static function cancelOrder(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $orderId = trim((string)($body['order_id'] ?? $body['razorpay_order_id'] ?? ''));
        if ($orderId === '') {
            return Response::error('order_id is required.', 400);
        }
        $payment = Database::get('SELECT * FROM payments WHERE order_id = ?', [$orderId]);
        if (!$payment) {
            return Response::error('Order not found.', 404);
        }
        if ($payment['student_email'] !== $user['email'] && !in_array($user['role'] ?? '', ['admin', 'super_admin'], true)) {
            return Response::error('Forbidden: cannot cancel another user order.', 403);
        }
        if (in_array(strtolower((string)$payment['status']), ['captured', 'refunded', 'reconciliation_required'], true)) {
            return Response::error('Captured or reconciliation-locked orders cannot be cancelled.', 409);
        }
        $res = self::releaseOrderReservation($orderId, 'cancelled', '', 'Order cancelled by user');
        return Response::json(['success' => true, 'payment' => $res['payment'], 'released' => $res['changed']]);
    }

    /**
     * Atomically captures an order and redeems any attached coupon reservation under InnoDB row locks.
     * If payment succeeds after reservation expiry and coupon capacity is exhausted, records a durable
     * payment_reconciliations entry instead of corrupting coupon counts or leaving an ambiguous state.
     */
    public static function captureOrderAtomic(string $orderId, string $paymentRef, string $source = 'verify'): array
    {
        $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';
        $now = self::nowUtc();
        return Database::transaction(static function () use ($orderId, $paymentRef, $source, $forUpdate, $now): array {
            $payment = Database::get("SELECT * FROM payments WHERE order_id = ?{$forUpdate}", [$orderId]);
            if (!$payment) {
                return ['found' => false, 'changed' => false, 'reconciled' => false, 'payment' => null];
            }
            $curStatus = strtolower((string)($payment['status'] ?? ''));
            if (in_array($curStatus, ['captured', 'refunded'], true)) {
                return ['found' => true, 'changed' => false, 'reconciled' => false, 'payment' => $payment];
            }
            if ($curStatus === 'reconciliation_required') {
                $existingRecon = Database::get(
                    'SELECT * FROM payment_reconciliations WHERE order_id = ? ORDER BY id DESC LIMIT 1',
                    [$orderId]
                );
                return [
                    'found' => true,
                    'changed' => false,
                    'reconciled' => true,
                    'payment' => $payment,
                    'reconciliation' => $existingRecon,
                ];
            }

            if (empty($payment['coupon_code'])) {
                $upd = Database::run(
                    "UPDATE payments SET status = 'captured', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status NOT IN ('captured', 'refunded', 'reconciliation_required')",
                    [$paymentRef, $payment['id']]
                );
                $fresh = Database::get('SELECT * FROM payments WHERE id = ?', [$payment['id']]);
                return ['found' => true, 'changed' => $upd['changes'] === 1, 'reconciled' => false, 'payment' => $fresh];
            }

            $code = strtoupper((string)$payment['coupon_code']);
            $coupon = Database::get("SELECT * FROM coupons WHERE UPPER(code) = ?{$forUpdate}", [$code]);
            $resRow = Database::get("SELECT * FROM coupon_reservations WHERE order_id = ?{$forUpdate}", [$orderId]);

            if ($coupon) {
                self::expireStaleReservations((int)$coupon['id'], $orderId);
            }

            $reconcile = static function (string $reasonCode, string $reasonMessage) use ($payment, $paymentRef, $orderId, $code, $resRow, $source, $now): array {
                if ($resRow && ($resRow['status'] ?? '') === 'reserved' && (string)$resRow['expires_at'] <= $now) {
                    Database::run(
                        "UPDATE coupon_reservations SET status = 'expired', released_at = COALESCE(released_at, ?), release_reason = COALESCE(release_reason, ?), updated_at = ? WHERE id = ? AND status = 'reserved'",
                        [$now, $reasonMessage, $now, $resRow['id']]
                    );
                }
                Database::run(
                    "UPDATE payments SET status = 'reconciliation_required', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status NOT IN ('captured', 'refunded', 'reconciliation_required')",
                    [$paymentRef, $payment['id']]
                );
                $refKey = $paymentRef !== '' ? $paymentRef : ('missing_ref_' . $orderId);
                $existingRecon = Database::get(
                    'SELECT * FROM payment_reconciliations WHERE order_id = ? AND gateway_payment_id = ?',
                    [$orderId, $refKey]
                );
                if (!$existingRecon) {
                    Database::run(
                        "INSERT INTO payment_reconciliations (order_id, gateway_payment_id, student_email, coupon_code, reservation_id, amount, currency, source, reason_code, reason_message, reconciliation_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_refund', ?, ?)",
                        [
                            $orderId,
                            $refKey,
                            $payment['student_email'],
                            $code,
                            $resRow['id'] ?? null,
                            (int)$payment['net_amount'],
                            (string)($payment['currency'] ?? 'INR'),
                            $source,
                            $reasonCode,
                            $reasonMessage,
                            $now,
                            $now,
                        ]
                    );
                    $existingRecon = Database::get(
                        'SELECT * FROM payment_reconciliations WHERE order_id = ? AND gateway_payment_id = ?',
                        [$orderId, $refKey]
                    );
                }
                Logger::audit(null, (string)$payment['student_email'], 'system', 'payment.reconciliation_required', 'order', $orderId, 'warning', [
                    'reasonCode' => $reasonCode,
                    'gatewayPaymentId' => $refKey,
                    'couponCode' => $code,
                    'source' => $source,
                ]);
                $fresh = Database::get('SELECT * FROM payments WHERE id = ?', [$payment['id']]);
                return [
                    'found' => true,
                    'changed' => true,
                    'reconciled' => true,
                    'payment' => $fresh,
                    'reconciliation' => $existingRecon,
                ];
            };

            if (!$coupon || (int)($coupon['is_active'] ?? 0) !== 1) {
                return $reconcile('COUPON_INACTIVE', 'Coupon is inactive or unavailable when payment succeeded.');
            }
            if (!empty($coupon['valid_until']) && strtotime((string)$coupon['valid_until'] . ' 23:59:59 UTC') < time()) {
                return $reconcile('COUPON_EXPIRED', 'Coupon expired before payment capture.');
            }

            $hasActiveReservation = $resRow && ($resRow['status'] ?? '') === 'reserved' && (string)$resRow['expires_at'] > $now;
            if (!$hasActiveReservation) {
                if ($resRow && ($resRow['status'] ?? '') === 'reserved' && (string)$resRow['expires_at'] <= $now) {
                    Database::run(
                        "UPDATE coupon_reservations SET status = 'expired', released_at = COALESCE(released_at, ?), release_reason = COALESCE(release_reason, 'Reservation TTL expired'), updated_at = ? WHERE id = ?",
                        [$now, $now, $resRow['id']]
                    );
                    $resRow['status'] = 'expired';
                }

                // Late or unreserved payment: verify both global & per-user remaining capacity before honouring.
                $limit = isset($coupon['usage_limit']) ? (int)$coupon['usage_limit'] : 0;
                if ($limit > 0) {
                    $activeOthers = Database::get(
                        "SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_id = ? AND status = 'reserved' AND expires_at > ? AND order_id != ?",
                        [$coupon['id'], $now, $orderId]
                    );
                    if (((int)$coupon['used_count'] + (int)($activeOthers['cnt'] ?? 0)) >= $limit) {
                        return $reconcile(
                            'RESERVATION_EXPIRED_CAPACITY_EXHAUSTED',
                            'Payment succeeded after coupon reservation expired/released and global coupon capacity was already exhausted.'
                        );
                    }
                }
                $perUserLimit = isset($coupon['per_user_limit']) ? (int)$coupon['per_user_limit'] : 0;
                if ($perUserLimit > 0) {
                    $userHolds = Database::get(
                        "SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_id = ? AND LOWER(student_email) = LOWER(?) AND order_id != ? AND (status = 'redeemed' OR (status = 'reserved' AND expires_at > ?))",
                        [$coupon['id'], $payment['student_email'], $orderId, $now]
                    );
                    if ((int)($userHolds['cnt'] ?? 0) >= $perUserLimit) {
                        return $reconcile(
                            'RESERVATION_EXPIRED_USER_LIMIT_REACHED',
                            'Payment succeeded after coupon reservation expired/released and per-user coupon limit was already reached.'
                        );
                    }
                }
            }

            $cUpd = Database::run(
                'UPDATE coupons SET used_count = used_count + 1 WHERE id = ? AND is_active = 1 AND (usage_limit IS NULL OR usage_limit <= 0 OR used_count < usage_limit)',
                [$coupon['id']]
            );
            if ($cUpd['changes'] !== 1) {
                return $reconcile('COUPON_CAPACITY_EXHAUSTED', 'Coupon usage limit exhausted during concurrent checkout.');
            }

            if ($resRow) {
                Database::run(
                    "UPDATE coupon_reservations SET status = 'redeemed', redeemed_at = ?, release_reason = COALESCE(release_reason, ?), updated_at = ? WHERE id = ?",
                    [$now, $hasActiveReservation ? 'Redeemed on payment capture' : 'Late payment captured within available capacity', $now, $resRow['id']]
                );
            } else {
                Database::run(
                    "INSERT INTO coupon_reservations (coupon_id, coupon_code, student_email, order_id, status, expires_at, redeemed_at, release_reason, created_at, updated_at) VALUES (?, ?, ?, ?, 'redeemed', ?, ?, 'Captured without prior reservation', ?, ?)",
                    [$coupon['id'], $code, $payment['student_email'], $orderId, $now, $now, $now, $now]
                );
            }

            $upd = Database::run(
                "UPDATE payments SET status = 'captured', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status NOT IN ('captured', 'refunded', 'reconciliation_required')",
                [$paymentRef, $payment['id']]
            );
            if ($upd['changes'] !== 1) {
                throw new RuntimeException('Concurrent payment status conflict during capture.');
            }

            $fresh = Database::get('SELECT * FROM payments WHERE id = ?', [$payment['id']]);
            return ['found' => true, 'changed' => true, 'reconciled' => false, 'payment' => $fresh];
        });
    }

    /**
     * Verifies gateway payment status, order_id binding, amount, and currency with Razorpay
     * when PAYMENT_PROVIDER !== 'mock'. Runs outside DB transactions.
     */
    public static function fetchAndVerifyGatewayPayment(
        string $orderId,
        string $paymentId,
        int $expectedNetAmount,
        string $expectedCurrency = 'INR'
    ): array {
        $provider = strtolower((string)Env::get('PAYMENT_PROVIDER', 'mock'));
        if ($provider === 'mock') {
            return ['ok' => true, 'mock' => true];
        }
        if ($paymentId === '') {
            return ['ok' => false, 'status' => 400, 'error' => 'gateway_payment_id is required for live/test Razorpay verification.'];
        }
        $keyId = (string)Env::get('PAYMENT_KEY_ID', '');
        $keySecret = (string)Env::get('PAYMENT_KEY_SECRET', '');
        if ($keyId === '' || $keySecret === '') {
            return ['ok' => false, 'status' => 500, 'error' => 'Payment gateway credentials are not configured.'];
        }
        $resp = HttpClient::request(
            'GET',
            'https://api.razorpay.com/v1/payments/' . rawurlencode($paymentId),
            ['Authorization' => 'Basic ' . base64_encode("{$keyId}:{$keySecret}")],
            null,
            12,
            ['api.razorpay.com']
        );
        if (!$resp['ok']) {
            return ['ok' => false, 'status' => 502, 'error' => 'Failed to verify payment with Razorpay gateway.'];
        }
        $rzp = json_decode($resp['body'], true);
        if (!is_array($rzp)) {
            return ['ok' => false, 'status' => 502, 'error' => 'Invalid gateway payment response.'];
        }
        if ((string)($rzp['order_id'] ?? '') !== $orderId) {
            return ['ok' => false, 'status' => 400, 'error' => 'Gateway payment order_id does not match local order.'];
        }
        if (strtolower((string)($rzp['status'] ?? '')) !== 'captured') {
            return ['ok' => false, 'status' => 409, 'error' => 'Payment is not captured at gateway (status: ' . ($rzp['status'] ?? 'unknown') . ').'];
        }
        if ((int)($rzp['amount'] ?? -1) !== $expectedNetAmount * 100) {
            return ['ok' => false, 'status' => 400, 'error' => 'Gateway payment amount mismatch.'];
        }
        if (strtoupper((string)($rzp['currency'] ?? '')) !== strtoupper($expectedCurrency)) {
            return ['ok' => false, 'status' => 400, 'error' => 'Gateway payment currency mismatch.'];
        }
        return ['ok' => true, 'gateway' => $rzp];
    }

    public static function verifyPayment(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $orderId = trim((string)($body['razorpay_order_id'] ?? $body['order_id'] ?? ''));
        $paymentId = trim((string)($body['razorpay_payment_id'] ?? $body['payment_id'] ?? $body['gateway_payment_id'] ?? ''));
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
        $gwCheck = self::fetchAndVerifyGatewayPayment(
            $orderId,
            $paymentId,
            (int)$payment['net_amount'],
            (string)($payment['currency'] ?? 'INR')
        );
        if (!$gwCheck['ok']) {
            return Response::error($gwCheck['error'], (int)$gwCheck['status']);
        }
        $ref = $paymentId !== '' ? $paymentId : ('pay_' . bin2hex(random_bytes(6)));
        try {
            $res = self::captureOrderAtomic($orderId, $ref, 'verify');
        } catch (RuntimeException $e) {
            return Response::error($e->getMessage(), 409);
        }
        if (!empty($res['reconciled'])) {
            return Response::json([
                'success' => false,
                'code' => 'RECONCILIATION_REQUIRED',
                'reconciliation_status' => $res['reconciliation']['reconciliation_status'] ?? 'pending_refund',
                'error' => 'Payment succeeded after coupon reservation expired and capacity was exhausted. Payment has been recorded for refund/reconciliation.',
                'payment' => $res['payment'],
                'reconciliation' => $res['reconciliation'] ?? null,
                'idempotent' => !$res['changed'],
            ], 409);
        }
        return Response::json(['success' => true, 'payment' => $res['payment'], 'idempotent' => !$res['changed']]);
    }

    public static function listReconciliations(array $authContext): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin']);
        $rows = Database::all('SELECT * FROM payment_reconciliations ORDER BY id DESC LIMIT 100');
        return Response::json(['success' => true, 'reconciliations' => $rows]);
    }

    /**
     * Finalizes a confirmed refund in DB after gateway verification (or mock mode).
     * Partial refunds do NOT restore coupon capacity; only confirmed full refunds restore capacity.
     */
    public static function finalizeConfirmedRefund(
        int $paymentId,
        int $refundAmount,
        string $refundId,
        string $reason,
        string $actorEmail
    ): array {
        $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';
        $now = self::nowUtc();
        return Database::transaction(static function () use ($paymentId, $refundAmount, $refundId, $reason, $actorEmail, $forUpdate, $now): array {
            $payment = Database::get("SELECT * FROM payments WHERE id = ?{$forUpdate}", [$paymentId]);
            if (!$payment) {
                throw new InvalidArgumentException('NOT_FOUND:Payment record not found.');
            }
            $prevStatus = strtolower((string)($payment['status'] ?? ''));
            if ($prevStatus === 'refunded') {
                return ['payment' => $payment, 'idempotent' => true, 'isFullRefund' => true];
            }

            $prevRefunded = (int)($payment['refund_amount'] ?? 0);
            $newTotalRefunded = min((int)$payment['net_amount'], $prevRefunded + $refundAmount);
            $isFullRefund = ($newTotalRefunded >= (int)$payment['net_amount']);
            $targetStatus = $isFullRefund ? 'refunded' : 'partially_refunded';

            Database::run(
                "UPDATE payments SET status = ?, refund_id = ?, refund_status = 'processed', refund_amount = ?, refund_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                [$targetStatus, $refundId, $newTotalRefunded, $reason, $paymentId]
            );

            // Partial refunds NEVER restore coupon capacity; only confirmed full refunds restore capacity.
            if ($isFullRefund) {
                $resRow = Database::get("SELECT * FROM coupon_reservations WHERE order_id = ?{$forUpdate}", [$payment['order_id']]);
                if ($resRow && ($resRow['status'] ?? '') === 'redeemed') {
                    Database::run(
                        "UPDATE coupon_reservations SET status = 'refunded', released_at = ?, release_reason = 'Full payment refund confirmed', updated_at = ? WHERE id = ? AND status = 'redeemed'",
                        [$now, $now, $resRow['id']]
                    );
                    Database::run(
                        'UPDATE coupons SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END WHERE id = ?',
                        [$resRow['coupon_id']]
                    );
                } elseif ($resRow && ($resRow['status'] ?? '') === 'reserved') {
                    Database::run(
                        "UPDATE coupon_reservations SET status = 'released', released_at = ?, release_reason = 'Full payment refund confirmed', updated_at = ? WHERE id = ? AND status = 'reserved'",
                        [$now, $now, $resRow['id']]
                    );
                }

                Database::run(
                    "UPDATE payment_reconciliations SET reconciliation_status = 'refunded', refund_reference = ?, resolved_by = ?, resolved_at = ?, updated_at = ? WHERE order_id = ? AND reconciliation_status != 'refunded'",
                    [$refundId, $actorEmail, $now, $now, $payment['order_id']]
                );
            }

            return [
                'payment' => Database::get('SELECT * FROM payments WHERE id = ?', [$paymentId]),
                'idempotent' => false,
                'isFullRefund' => $isFullRefund,
            ];
        });
    }

    public static function refundPayment(array $authContext, int $id, array $body): mixed
    {
        $admin = AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin']);
        $forUpdate = Database::driver() === 'mysql' ? ' FOR UPDATE' : '';
        $now = self::nowUtc();
        $provider = strtolower((string)Env::get('PAYMENT_PROVIDER', 'mock'));

        // Transaction #1: Validate state, prevent duplicate/concurrent refunds, and mark pending BEFORE external HTTP.
        try {
            $prep = Database::transaction(static function () use ($id, $body, $forUpdate): array {
                $payment = Database::get("SELECT * FROM payments WHERE id = ?{$forUpdate}", [$id]);
                if (!$payment) {
                    throw new InvalidArgumentException('NOT_FOUND:Payment record not found.');
                }
                $status = strtolower((string)($payment['status'] ?? ''));
                $curRefundStatus = strtolower((string)($payment['refund_status'] ?? 'none'));
                if ($status === 'refunded') {
                    throw new RuntimeException('Payment has already been fully refunded.');
                }
                if ($curRefundStatus === 'pending') {
                    throw new RuntimeException('A refund is already pending confirmation for this payment.');
                }
                if (!in_array($status, ['captured', 'partially_refunded', 'reconciliation_required'], true)) {
                    throw new InvalidArgumentException('BAD_REQUEST:Only captured, partially_refunded, or reconciliation-pending payments can be refunded.');
                }
                $remaining = (int)$payment['net_amount'] - (int)($payment['refund_amount'] ?? 0);
                $refundAmount = isset($body['refund_amount']) ? (int)$body['refund_amount'] : $remaining;
                $reason = Security::sanitizeText($body['reason'] ?? 'Admin refund', 300);
                if ($refundAmount <= 0 || $refundAmount > $remaining) {
                    throw new InvalidArgumentException('BAD_REQUEST:Invalid refund amount.');
                }

                $upd = Database::run(
                    "UPDATE payments SET refund_status = 'pending', refund_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('captured', 'partially_refunded', 'reconciliation_required') AND (refund_status IS NULL OR refund_status != 'pending')",
                    [$reason, $id]
                );
                if ($upd['changes'] !== 1) {
                    throw new RuntimeException('Concurrent refund already in progress.');
                }

                return ['payment' => $payment, 'refundAmount' => $refundAmount, 'reason' => $reason];
            });
        } catch (InvalidArgumentException $e) {
            $msg = $e->getMessage();
            if (str_starts_with($msg, 'NOT_FOUND:')) {
                return Response::error(substr($msg, 10), 404);
            }
            return Response::error(str_replace('BAD_REQUEST:', '', $msg), 400);
        } catch (RuntimeException $e) {
            return Response::error($e->getMessage(), 409);
        }

        $payment = $prep['payment'];
        $refundAmount = (int)$prep['refundAmount'];
        $reason = (string)$prep['reason'];
        $refundId = 'rfnd_mock_' . $id . '_' . $refundAmount;

        // External Razorpay Refund API / Verification runs strictly OUTSIDE any database transaction.
        if ($provider !== 'mock') {
            $gatewayPaymentId = trim((string)($payment['gateway_payment_id'] ?? ''));
            if ($gatewayPaymentId === '') {
                Database::run("UPDATE payments SET refund_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$id]);
                return Response::error('Missing gateway_payment_id; cannot process or verify Razorpay refund.', 400);
            }
            $keyId = (string)Env::get('PAYMENT_KEY_ID', '');
            $keySecret = (string)Env::get('PAYMENT_KEY_SECRET', '');
            if ($keyId === '' || $keySecret === '') {
                Database::run("UPDATE payments SET refund_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$id]);
                return Response::error('Razorpay credentials are not configured.', 500);
            }

            $verifyRefundId = trim((string)($body['verify_refund_id'] ?? ''));
            $authHeader = ['Authorization' => 'Basic ' . base64_encode("{$keyId}:{$keySecret}"), 'Content-Type' => 'application/json'];
            if ($verifyRefundId !== '') {
                // Verify an admin-initiated Razorpay Dashboard refund directly against Razorpay API (never trust unverified refs).
                $resp = HttpClient::request(
                    'GET',
                    'https://api.razorpay.com/v1/payments/' . rawurlencode($gatewayPaymentId) . '/refunds/' . rawurlencode($verifyRefundId),
                    $authHeader,
                    null,
                    15,
                    ['api.razorpay.com']
                );
            } else {
                $payload = json_encode([
                    'amount' => $refundAmount * 100,
                    'notes' => ['order_id' => $payment['order_id'], 'reason' => $reason, 'idempotency_key' => 'mc_rfnd_' . $id . '_' . $refundAmount],
                ]);
                $resp = HttpClient::request(
                    'POST',
                    'https://api.razorpay.com/v1/payments/' . rawurlencode($gatewayPaymentId) . '/refund',
                    $authHeader,
                    $payload ?: '{}',
                    15,
                    ['api.razorpay.com']
                );
            }

            $rzp = json_decode((string)$resp['body'], true);
            $httpStatus = (int)($resp['status'] ?? 0);
            if ($httpStatus >= 400 && $httpStatus < 500) {
                Database::run("UPDATE payments SET refund_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$id]);
                return Response::error('Gateway rejected refund request: ' . ($rzp['error']['description'] ?? 'HTTP ' . $httpStatus), 502);
            }
            if (!$resp['ok'] || !is_array($rzp) || empty($rzp['id'])) {
                Database::transaction(static function () use ($id, $payment, $gatewayPaymentId, $refundAmount, $now): void {
                    Database::run("UPDATE payments SET refund_status = 'reconciliation_required', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$id]);
                    $reconKey = 'rfnd_ambig_' . $id;
                    $exists = Database::get('SELECT id FROM payment_reconciliations WHERE order_id = ? AND gateway_payment_id = ?', [$payment['order_id'], $reconKey]);
                    if (!$exists) {
                        Database::run(
                            "INSERT INTO payment_reconciliations (order_id, gateway_payment_id, student_email, coupon_code, amount, currency, source, reason_code, reason_message, reconciliation_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'refund', 'REFUND_GATEWAY_AMBIGUOUS', 'Refund gateway call timed out or returned ambiguous response; manual verification required.', 'manual_review', ?, ?)",
                            [$payment['order_id'], $reconKey, $payment['student_email'], $payment['coupon_code'] ?? null, $refundAmount, (string)($payment['currency'] ?? 'INR'), $now, $now]
                        );
                    }
                });
                return Response::error('Ambiguous gateway response while processing refund; flagged for reconciliation.', 502);
            }

            if ((string)($rzp['payment_id'] ?? '') !== $gatewayPaymentId || (int)($rzp['amount'] ?? -1) !== $refundAmount * 100) {
                Database::run("UPDATE payments SET refund_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$id]);
                return Response::error('Gateway refund response payment_id or amount mismatch.', 502);
            }

            $refundId = (string)$rzp['id'];
            $gwRefundStatus = strtolower((string)($rzp['status'] ?? 'pending'));
            if ($gwRefundStatus === 'failed') {
                Database::run("UPDATE payments SET refund_id = ?, refund_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$refundId, $id]);
                return Response::error('Gateway reported refund failed.', 502);
            }
            if ($gwRefundStatus !== 'processed') {
                // Pending refund: keep payment un-refunded and coupon un-restored until refund.processed webhook or verify_refund_id confirms.
                Database::run("UPDATE payments SET refund_id = ?, refund_status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$refundId, $id]);
                $pendingRow = Database::get('SELECT * FROM payments WHERE id = ?', [$id]);
                Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'payment.refund_pending', 'payment', (string)$id, 'success', ['refundId' => $refundId, 'refundAmount' => $refundAmount]);
                return Response::json(['success' => true, 'pending' => true, 'refund_status' => 'pending', 'payment' => $pendingRow], 202);
            }
        }

        $finalized = self::finalizeConfirmedRefund($id, $refundAmount, $refundId, $reason, (string)$admin['email']);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'payment.refunded', 'payment', (string)$id, 'success', [
            'refundId' => $refundId,
            'refundAmount' => $refundAmount,
            'isFullRefund' => $finalized['isFullRefund'],
        ]);
        return Response::json([
            'success' => true,
            'payment' => $finalized['payment'],
            'refund_id' => $refundId,
            'is_full_refund' => $finalized['isFullRefund'],
        ]);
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
            'SELECT sp.*, cs.title AS service_title, cs.assigned_expert_type AS service_category FROM service_purchases sp JOIN counselling_services cs ON sp.service_id = cs.id WHERE sp.student_email = ? ORDER BY sp.id DESC',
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
