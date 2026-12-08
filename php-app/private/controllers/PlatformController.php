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
        $seniors = Database::get("SELECT COUNT(*) AS count FROM seniors WHERE is_verified = 1 OR status = 'approved' OR status = 'active'");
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
        $secret = (string)Env::get('PAYMENT_WEBHOOK_SECRET', '');
        if ($secret === '' || $secret === 'dev-webhook-secret') {
            return Response::error('Payment webhook secret is not configured.', 500);
        }
        $expected = hash_hmac('sha256', $rawBody, $secret);
        if (!hash_equals($expected, $sig)) {
            return Response::error('Invalid webhook signature.', 401);
        }

        $payload = json_decode($rawBody, true);
        if (!is_array($payload)) {
            return Response::error('Invalid webhook JSON payload.', 400);
        }

        $event = (string)($payload['event'] ?? '');
        $paymentEntity = $payload['payload']['payment']['entity'] ?? [];
        $orderId = (string)($paymentEntity['order_id'] ?? $payload['payload']['order']['entity']['id'] ?? '');
        $paymentId = (string)($paymentEntity['id'] ?? '');

        if ($orderId !== '' && in_array($event, ['payment.captured', 'order.paid', 'payment.failed'], true)) {
            $reconciled = false;
            $reconciliationStatus = null;
            if (in_array($event, ['payment.captured', 'order.paid'], true)) {
                try {
                    $cap = PaymentsController::captureOrderAtomic($orderId, $paymentId, 'webhook');
                    $stateChanged = $cap['changed'];
                    $reconciled = !empty($cap['reconciled']);
                    $reconciliationStatus = $cap['reconciliation']['reconciliation_status'] ?? null;
                } catch (RuntimeException $e) {
                    return Response::error($e->getMessage(), 409);
                }
            } else {
                $rel = PaymentsController::releaseOrderReservation($orderId, 'failed', $paymentId, 'Webhook payment.failed');
                $stateChanged = $rel['changed'];
            }
            $purchaseChanged = Database::transaction(static function () use ($event, $orderId, $paymentId, $reconciled): bool {
                $changed = false;
                $purchase = Database::get('SELECT id, payment_status FROM service_purchases WHERE order_id = ?', [$orderId]);
                if ($purchase) {
                    $curPurchase = (string)($purchase['payment_status'] ?? '');
                    if (in_array($event, ['payment.captured', 'order.paid'], true)) {
                        $targetStatus = $reconciled ? 'Reconciliation Required' : 'Payment Successful';
                        if ($curPurchase !== $targetStatus) {
                            Database::run(
                                'UPDATE service_purchases SET payment_status = ?, payment_gateway_ref = COALESCE(NULLIF(?, \'\'), payment_gateway_ref), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                                [$targetStatus, $paymentId, $purchase['id']]
                            );
                            $changed = true;
                        }
                    } elseif ($event === 'payment.failed' && $curPurchase === 'Pending Payment') {
                        Database::run(
                            "UPDATE service_purchases SET payment_status = 'Payment Failed', payment_gateway_ref = COALESCE(NULLIF(?, ''), payment_gateway_ref), updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                            [$paymentId, $purchase['id']]
                        );
                        $changed = true;
                    }
                }
                return $changed;
            });
            if ($stateChanged || $purchaseChanged) {
                Logger::audit(null, null, 'webhook', 'payment.webhook_' . $event, 'order', $orderId, $reconciled ? 'warning' : 'success', [
                    'paymentId' => $paymentId,
                    'reconciled' => $reconciled,
                ]);
            }
            if ($reconciled) {
                return Response::json([
                    'success' => true,
                    'received' => true,
                    'event' => $event,
                    'reconciliation_required' => true,
                    'reconciliation_status' => $reconciliationStatus ?? 'pending_refund',
                ]);
            }
        } elseif (in_array($event, ['refund.processed', 'refund.failed'], true)) {
            $refundEntity = $payload['payload']['refund']['entity'] ?? [];
            $gwPaymentId = (string)($refundEntity['payment_id'] ?? '');
            $gwRefundId = (string)($refundEntity['id'] ?? '');
            $gwRefundAmt = (int)floor(((int)($refundEntity['amount'] ?? 0)) / 100);
            if ($gwPaymentId !== '' && $gwRefundId !== '') {
                $payRow = Database::get('SELECT * FROM payments WHERE gateway_payment_id = ?', [$gwPaymentId]);
                if ($payRow) {
                    if ($event === 'refund.processed' && $gwRefundAmt > 0) {
                        PaymentsController::finalizeConfirmedRefund(
                            (int)$payRow['id'],
                            $gwRefundAmt,
                            $gwRefundId,
                            (string)($payRow['refund_reason'] ?? 'Webhook refund.processed'),
                            'webhook'
                        );
                    } elseif ($event === 'refund.failed') {
                        Database::run(
                            "UPDATE payments SET refund_id = ?, refund_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status != 'refunded'",
                            [$gwRefundId, $payRow['id']]
                        );
                    }
                    Logger::audit(null, (string)$payRow['student_email'], 'webhook', 'payment.' . $event, 'payment', (string)$payRow['id'], 'success', ['refundId' => $gwRefundId]);
                }
            }
        }

        return Response::json(['success' => true, 'received' => true, 'event' => $event]);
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
        $orderId = trim((string)($body['order_id'] ?? $body['purchase_id'] ?? ''));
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

        $paymentId = trim((string)($body['razorpay_payment_id'] ?? $body['gateway_payment_id'] ?? ''));
        $signature = trim((string)($body['razorpay_signature'] ?? $body['signature'] ?? ''));
        $suppliedGatewayOrderId = trim((string)($body['razorpay_order_id'] ?? ''));
        if ($suppliedGatewayOrderId !== '' && $suppliedGatewayOrderId !== (string)$purchase['order_id']) {
            return Response::error('Order ID mismatch: supplied razorpay_order_id does not belong to this purchase.', 400);
        }

        $payment = Database::get('SELECT * FROM payments WHERE order_id = ?', [$purchase['order_id']]);
        if (!$payment) {
            return Response::error('Corresponding payment order record not found.', 404);
        }
        $curPayStatus = strtolower((string)($payment['status'] ?? ''));
        if (in_array($curPayStatus, ['failed', 'cancelled', 'refunded'], true)) {
            return Response::error('Cannot verify a failed, cancelled, or refunded payment.', 409);
        }

        if (!self::verifyRazorpaySignature((string)$purchase['order_id'], $paymentId, $signature)) {
            return Response::error('Invalid payment signature verification.', 400);
        }
        if ($curPayStatus !== 'captured') {
            $gwCheck = PaymentsController::fetchAndVerifyGatewayPayment(
                (string)$purchase['order_id'],
                $paymentId,
                (int)$payment['net_amount'],
                (string)($payment['currency'] ?? 'INR')
            );
            if (!$gwCheck['ok']) {
                return Response::error($gwCheck['error'], (int)$gwCheck['status']);
            }
        }

        $ref = $paymentId !== '' ? $paymentId : ('pay_' . bin2hex(random_bytes(6)));
        $cap = PaymentsController::captureOrderAtomic((string)$purchase['order_id'], $ref, 'service_verify');
        if (!empty($cap['reconciled'])) {
            Database::run(
                "UPDATE service_purchases SET payment_status = 'Reconciliation Required', payment_gateway_ref = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                [$ref, $purchase['id']]
            );
            return Response::json([
                'success' => false,
                'code' => 'RECONCILIATION_REQUIRED',
                'error' => 'Payment succeeded after coupon reservation expired; recorded for reconciliation.',
                'payment' => $cap['payment'],
            ], 409);
        }

        Database::run(
            "UPDATE service_purchases SET payment_status = 'Payment Successful', payment_gateway_ref = COALESCE(NULLIF(?, ''), payment_gateway_ref), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND payment_status != 'Payment Successful'",
            [$ref, $purchase['id']]
        );
        return Response::json(['success' => true, 'payment_ref' => $ref, 'payment' => $cap['payment'], 'idempotent' => !$cap['changed']]);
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
