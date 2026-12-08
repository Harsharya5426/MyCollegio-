<?php
declare(strict_types=1);

/**
 * Genuine Multi-Process Concurrent MariaDB Coupon Redemption Test.
 * Spawns independent PHP CLI processes concurrently against 10.4.32-MariaDB (InnoDB)
 * to verify row-level locking (SELECT ... FOR UPDATE + atomic conditional UPDATE).
 */

$privateRoot = dirname(__DIR__, 2) . '/php-app/private';
require_once $privateRoot . '/core/Router.php';
Router::loadCore();

$_ENV['DB_HOST'] = getenv('TEST_DB_HOST') ?: '127.0.0.1';
$_ENV['DB_PORT'] = getenv('TEST_DB_PORT') ?: '3307';
$_ENV['DB_NAME'] = getenv('TEST_DB_NAME') ?: 'mycollegio_test';
$_ENV['DB_USER'] = getenv('TEST_DB_USER') ?: 'root';
$_ENV['DB_PASS'] = getenv('TEST_DB_PASS') !== false ? (string)getenv('TEST_DB_PASS') : '';
$_ENV['NODE_ENV'] = 'test';
$_ENV['APP_SECRET'] = 'test-app-secret-at-least-32-characters-long';

Response::$testMode = true;

// Worker mode: executed by spawned child processes
if (($argv[1] ?? '') === '--worker') {
    $orderId = (string)($argv[2] ?? '');
    try {
        $res = PaymentsController::captureOrderAtomic($orderId, 'pay_conc_' . $orderId, 'webhook');
        echo json_encode(['ok' => true, 'changed' => $res['changed'], 'reconciled' => !empty($res['reconciled'])]) . "\n";
        exit(0);
    } catch (Throwable $e) {
        echo json_encode(['ok' => false, 'error' => $e->getMessage()]) . "\n";
        exit(2);
    }
}

if (($argv[1] ?? '') === '--reserve-worker') {
    $code = (string)($argv[2] ?? '');
    $email = (string)($argv[3] ?? '');
    $authCtx = [
        'user' => [
            'id' => 999999,
            'email' => $email,
            'role' => 'student',
            'status' => 'active',
        ],
    ];
    try {
        PaymentsController::createOrder($authCtx, ['item_type' => 'premium_videos', 'item_ref_id' => 'senior-insider', 'coupon_code' => $code]);
        echo json_encode(['status' => 500]) . "\n";
        exit(2);
    } catch (ResponseSentException $e) {
        echo json_encode([
            'status' => $e->statusCode,
            'order_id' => $e->payload['order']['order_id'] ?? null,
            'error' => $e->payload['error'] ?? null,
        ]) . "\n";
        exit(0);
    } catch (Throwable $e) {
        echo json_encode(['status' => 500, 'error' => $e->getMessage()]) . "\n";
        exit(2);
    }
}

$pdo = Database::connect();
$ver = (string)(Database::get('SELECT VERSION() AS v')['v'] ?? 'unknown');
echo "Running genuine multi-process concurrency test on {$ver}...\n";

$runConcurrentReserveBatch = static function (string $code, int $limit, int $initialUsed, int $perUserLimit, array $emails): array {
    Database::run('DELETE FROM payment_reconciliations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupon_reservations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM payments WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupons WHERE code = ?', [$code]);
    Database::run(
        'INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES (?, ?, 20, ?, ?, ?, 1)',
        [$code, 'percent', $limit, $initialUsed, $perUserLimit]
    );

    $phpBin = escapeshellarg(PHP_BINARY);
    $script = escapeshellarg(__FILE__);
    $procs = [];
    $pipesList = [];
    foreach ($emails as $email) {
        $cmd = "{$phpBin} {$script} --reserve-worker " . escapeshellarg($code) . ' ' . escapeshellarg($email);
        $p = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $procs[] = $p;
        $pipesList[] = $pipes;
    }

    $created = 0;
    $rejected = 0;
    foreach ($procs as $idx => $p) {
        $out = trim((string)stream_get_contents($pipesList[$idx][1]));
        fclose($pipesList[$idx][1]);
        fclose($pipesList[$idx][2]);
        $exitCode = proc_close($p);
        $json = json_decode($out, true);
        if ($exitCode === 0 && (int)($json['status'] ?? 0) === 201) {
            $created++;
        } else {
            $rejected++;
        }
    }

    $resCnt = (int)(Database::get("SELECT COUNT(*) AS cnt FROM coupon_reservations WHERE coupon_code = ? AND status = 'reserved'", [$code])['cnt'] ?? -1);
    $payCnt = (int)(Database::get("SELECT COUNT(*) AS cnt FROM payments WHERE coupon_code = ? AND status = 'created'", [$code])['cnt'] ?? -1);

    Database::run('DELETE FROM payment_reconciliations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupon_reservations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM payments WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupons WHERE code = ?', [$code]);

    return compact('created', 'rejected', 'resCnt', 'payCnt');
};

$runConcurrentCaptureBatch = static function (string $code, int $limit, int $numProcs): array {
    $prefix = 'conc_' . bin2hex(random_bytes(4));
    Database::run('DELETE FROM payment_reconciliations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupon_reservations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM payments WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupons WHERE code = ?', [$code]);
    Database::run(
        'INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES (?, ?, 20, ?, 0, 5, 1)',
        [$code, 'percent', $limit]
    );
    $orders = [];
    for ($i = 0; $i < $numProcs; $i++) {
        $oid = "{$prefix}_{$i}";
        $orders[] = $oid;
        Database::run(
            "INSERT INTO payments (order_id, gateway, student_email, item_type, gross_amount, discount_amount, net_amount, coupon_code, status) VALUES (?, 'mock', ?, 'counselling_service', 500, 100, 400, ?, 'created')",
            [$oid, "conc_{$i}@test.com", $code]
        );
    }

    $phpBin = escapeshellarg(PHP_BINARY);
    $script = escapeshellarg(__FILE__);
    $procs = [];
    $pipesList = [];
    foreach ($orders as $oid) {
        $cmd = "{$phpBin} {$script} --worker " . escapeshellarg($oid);
        $p = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $procs[] = $p;
        $pipesList[] = $pipes;
    }

    $capturedProcs = 0;
    $reconciledProcs = 0;
    foreach ($procs as $idx => $p) {
        $out = trim((string)stream_get_contents($pipesList[$idx][1]));
        fclose($pipesList[$idx][1]);
        fclose($pipesList[$idx][2]);
        $exitCode = proc_close($p);
        $json = json_decode($out, true);
        if ($exitCode === 0 && !empty($json['ok']) && !empty($json['changed']) && empty($json['reconciled'])) {
            $capturedProcs++;
        } elseif ($exitCode === 0 && !empty($json['reconciled'])) {
            $reconciledProcs++;
        }
    }

    $finalCoupon = Database::get('SELECT used_count FROM coupons WHERE code = ?', [$code]);
    $capturedCnt = Database::get("SELECT COUNT(*) AS cnt FROM payments WHERE coupon_code = ? AND status = 'captured'", [$code]);
    $reconCnt = Database::get('SELECT COUNT(*) AS cnt FROM payment_reconciliations WHERE coupon_code = ?', [$code]);
    $usedCount = (int)($finalCoupon['used_count'] ?? -1);
    $captured = (int)($capturedCnt['cnt'] ?? -1);
    $reconciliations = (int)($reconCnt['cnt'] ?? -1);

    Database::run('DELETE FROM payment_reconciliations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupon_reservations WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM payments WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupons WHERE code = ?', [$code]);

    return compact('capturedProcs', 'reconciledProcs', 'usedCount', 'captured', 'reconciliations');
};

// Test 1: Global usage_limit=1 under 4 concurrent createOrder() processes
$r1 = $runConcurrentReserveBatch('RES_GLB1', 1, 0, 5, ['u1@test.com', 'u2@test.com', 'u3@test.com', 'u4@test.com']);
if ($r1['created'] !== 1 || $r1['rejected'] !== 3 || $r1['resCnt'] !== 1 || $r1['payCnt'] !== 1) {
    throw new RuntimeException('Concurrency reserve test 1 failed: ' . json_encode($r1));
}
echo "  PASS: 1. Global usage_limit=1 under 4 concurrent createOrder processes -> 1 reserved, 3 rejected\n";

// Test 2: Global usage_limit=2 (>1) under 5 concurrent createOrder() processes
$r2 = $runConcurrentReserveBatch('RES_GLB2', 2, 0, 5, ['u1@test.com', 'u2@test.com', 'u3@test.com', 'u4@test.com', 'u5@test.com']);
if ($r2['created'] !== 2 || $r2['rejected'] !== 3 || $r2['resCnt'] !== 2 || $r2['payCnt'] !== 2) {
    throw new RuntimeException('Concurrency reserve test 2 failed: ' . json_encode($r2));
}
echo "  PASS: 2. Global usage_limit=2 under 5 concurrent createOrder processes -> 2 reserved, 3 rejected\n";

// Test 3: Per-user per_user_limit=1 under 4 concurrent createOrder() processes for the SAME user
$r3 = $runConcurrentReserveBatch('RES_USR1', 10, 0, 1, ['sameuser@test.com', 'sameuser@test.com', 'sameuser@test.com', 'sameuser@test.com']);
if ($r3['created'] !== 1 || $r3['rejected'] !== 3 || $r3['resCnt'] !== 1 || $r3['payCnt'] !== 1) {
    throw new RuntimeException('Concurrency reserve test 3 failed: ' . json_encode($r3));
}
echo "  PASS: 3. Per-user limit=1 under 4 concurrent createOrder processes -> 1 reserved, 3 rejected\n";

// Test 4: 5 simultaneous different users competing for the LAST remaining reservation (usage_limit=3, used_count=2)
$r4 = $runConcurrentReserveBatch('RES_LAST1', 3, 2, 1, ['a@test.com', 'b@test.com', 'c@test.com', 'd@test.com', 'e@test.com']);
if ($r4['created'] !== 1 || $r4['rejected'] !== 4 || $r4['resCnt'] !== 1 || $r4['payCnt'] !== 1) {
    throw new RuntimeException('Concurrency reserve test 4 failed: ' . json_encode($r4));
}
echo "  PASS: 4. 5 simultaneous users competing for last reservation -> 1 reserved, 4 rejected\n";

// Test 5: Concurrent captureOrderAtomic race for usage_limit=1 with 2 processes (1 captured, 1 reconciled)
$c1 = $runConcurrentCaptureBatch('CONC_LIMIT1', 1, 2);
if ($c1['capturedProcs'] !== 1 || $c1['reconciledProcs'] !== 1 || $c1['usedCount'] !== 1 || $c1['captured'] !== 1 || $c1['reconciliations'] !== 1) {
    throw new RuntimeException('Concurrency capture test 5 failed: ' . json_encode($c1));
}
echo "  PASS: 5. 2 simultaneous capture processes for usage_limit=1 -> 1 captured, 1 reconciled, used_count=1\n";

// Test 6: Concurrent captureOrderAtomic race for usage_limit=2 with 5 processes (2 captured, 3 reconciled)
$c2 = $runConcurrentCaptureBatch('CONC_LIMIT2', 2, 5);
if ($c2['capturedProcs'] !== 2 || $c2['reconciledProcs'] !== 3 || $c2['usedCount'] !== 2 || $c2['captured'] !== 2 || $c2['reconciliations'] !== 3) {
    throw new RuntimeException('Concurrency capture test 6 failed: ' . json_encode($c2));
}
echo "  PASS: 6. 5 simultaneous capture processes for usage_limit=2 -> 2 captured, 3 reconciled, used_count=2\n";

echo "\nCompleted: 6/6 genuine multi-process MariaDB concurrency tests passed on {$ver}.\n";
