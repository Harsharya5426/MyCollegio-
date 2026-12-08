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

// Worker mode: executed by spawned child processes
if (($argv[1] ?? '') === '--worker') {
    $orderId = (string)($argv[2] ?? '');
    try {
        $res = PaymentsController::captureOrderAtomic($orderId, 'pay_conc_' . $orderId);
        echo json_encode(['ok' => true, 'changed' => $res['changed']]) . "\n";
        exit(0);
    } catch (Throwable $e) {
        echo json_encode(['ok' => false, 'error' => $e->getMessage()]) . "\n";
        exit(2);
    }
}

$pdo = Database::connect();
$ver = (string)(Database::get('SELECT VERSION() AS v')['v'] ?? 'unknown');
echo "Running genuine multi-process concurrency test on {$ver}...\n";

$runConcurrentBatch = static function (string $code, int $limit, int $numProcs) use ($pdo): array {
    $prefix = 'conc_' . bin2hex(random_bytes(4));
    Database::run('DELETE FROM coupons WHERE code = ?', [$code]);
    Database::run(
        'INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, is_active) VALUES (?, ?, 20, ?, 0, 1)',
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

    $successes = 0;
    $failures = 0;
    foreach ($procs as $idx => $p) {
        $out = trim((string)stream_get_contents($pipesList[$idx][1]));
        fclose($pipesList[$idx][1]);
        fclose($pipesList[$idx][2]);
        $exitCode = proc_close($p);
        $json = json_decode($out, true);
        if ($exitCode === 0 && !empty($json['ok']) && !empty($json['changed'])) {
            $successes++;
        } else {
            $failures++;
        }
    }

    $finalCoupon = Database::get('SELECT used_count FROM coupons WHERE code = ?', [$code]);
    $capturedCnt = Database::get("SELECT COUNT(*) AS cnt FROM payments WHERE coupon_code = ? AND status = 'captured'", [$code]);
    $usedCount = (int)($finalCoupon['used_count'] ?? -1);
    $captured = (int)($capturedCnt['cnt'] ?? -1);

    Database::run('DELETE FROM payments WHERE coupon_code = ?', [$code]);
    Database::run('DELETE FROM coupons WHERE code = ?', [$code]);

    return compact('successes', 'failures', 'usedCount', 'captured');
};

// Test 1: usage_limit=1 with 2 truly concurrent PHP processes
$r1 = $runConcurrentBatch('CONC_LIMIT1', 1, 2);
if ($r1['successes'] !== 1 || $r1['failures'] !== 1 || $r1['usedCount'] !== 1 || $r1['captured'] !== 1) {
    throw new RuntimeException('Concurrency test 1 failed: ' . json_encode($r1));
}
echo "  PASS: 1. 2 simultaneous processes for usage_limit=1 -> 1 captured, 1 rejected, used_count=1\n";

// Test 2: usage_limit=2 with 5 truly concurrent PHP processes
$r2 = $runConcurrentBatch('CONC_LIMIT2', 2, 5);
if ($r2['successes'] !== 2 || $r2['failures'] !== 3 || $r2['usedCount'] !== 2 || $r2['captured'] !== 2) {
    throw new RuntimeException('Concurrency test 2 failed: ' . json_encode($r2));
}
echo "  PASS: 2. 5 simultaneous processes for usage_limit=2 -> 2 captured, 3 rejected, used_count=2\n";

echo "\nCompleted: 2/2 genuine multi-process MariaDB concurrency tests passed on {$ver}.\n";
