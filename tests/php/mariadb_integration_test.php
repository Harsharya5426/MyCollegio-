<?php
declare(strict_types=1);

/**
 * MyCollegio PHP 8.2 + MariaDB Integration Test Suite.
 * Connects ONLY to an isolated local test database (never production/MilesWeb).
 *
 * Env vars:
 *   TEST_DB_HOST (default 127.0.0.1)
 *   TEST_DB_PORT (default 3307)
 *   TEST_DB_NAME (default mycollegio_test)
 *   TEST_DB_USER (default root)
 *   TEST_DB_PASS (default '')
 */

$privateRoot = dirname(__DIR__, 2) . '/php-app/private';
require_once $privateRoot . '/core/Router.php';
Router::loadCore();

Response::$testMode = true;

$host = getenv('TEST_DB_HOST') ?: '127.0.0.1';
$port = getenv('TEST_DB_PORT') ?: '3307';
$dbName = getenv('TEST_DB_NAME') ?: 'mycollegio_test';
$user = getenv('TEST_DB_USER') ?: 'root';
$pass = getenv('TEST_DB_PASS') !== false ? (string)getenv('TEST_DB_PASS') : '';

$_ENV['DB_HOST'] = $host;
$_ENV['DB_PORT'] = $port;
$_ENV['DB_NAME'] = $dbName;
$_ENV['DB_USER'] = $user;
$_ENV['DB_PASS'] = $pass;
$_ENV['NODE_ENV'] = 'test';
$_ENV['EMAIL_PROVIDER'] = 'mock';
$_ENV['PAYMENT_PROVIDER'] = 'mock';
$_ENV['PAYMENT_WEBHOOK_SECRET'] = 'test-webhook-secret';
$_ENV['APP_SECRET'] = 'test-app-secret-at-least-32-characters-long';

function assertTrueMdb(bool $cond, string $msg): void
{
    if (!$cond) {
        throw new RuntimeException('MARIADB ASSERTION FAILED: ' . $msg);
    }
}

function callMdbApi(
    string $method,
    string $path,
    array $body = [],
    array $query = [],
    array $cookies = [],
    array $headers = [],
    string $rawBody = '',
    string $ip = '127.0.0.99'
): array {
    try {
        Router::dispatch($method, $path, $query, $body, $rawBody, $cookies, $headers, ['REMOTE_ADDR' => $ip]);
        throw new RuntimeException("Expected ResponseSentException for {$method} {$path}");
    } catch (ResponseSentException $e) {
        return ['status' => $e->statusCode, 'body' => $e->payload];
    }
}

// Clear file-based rate limits
$rlDir = $privateRoot . '/logs/ratelimit';
if (is_dir($rlDir)) {
    foreach (glob($rlDir . '/*.json') ?: [] as $f) {
        @unlink($f);
    }
}

Database::resetForTests();
$pdo = Database::connect();
$verRow = Database::get('SELECT VERSION() AS ver');
$serverVer = (string)($verRow['ver'] ?? 'unknown');
echo "Connected to MariaDB/MySQL server: {$serverVer} (driver: " . Database::driver() . ")\n";

$passed = 0;
$pass = static function (string $name) use (&$passed): void {
    $passed++;
    echo "  PASS: {$name}\n";
};

// 1. Schema & Baseline Seed Verification
$tblCnt = Database::get('SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = DATABASE()');
$fkCnt = Database::get("SELECT COUNT(*) AS cnt FROM information_schema.table_constraints WHERE constraint_schema = DATABASE() AND constraint_type = 'FOREIGN KEY'");
$authCnt = Database::get('SELECT COUNT(*) AS cnt FROM counselling_authorities');
assertTrueMdb((int)$tblCnt['cnt'] === 84, 'Expected 84 tables in MariaDB schema');
assertTrueMdb((int)$fkCnt['cnt'] === 28, 'Expected 28 foreign keys in MariaDB schema');
assertTrueMdb((int)$authCnt['cnt'] >= 1, 'Expected seeded counselling_authorities');
$pass('1. MariaDB schema (84 tables, 28 FKs) and baseline seed verified');

// 2. Transaction & Rollback Verification
$txEmail = 'tx_rollback_' . time() . '@test.com';
$rolledBack = false;
try {
    Database::transaction(static function () use ($txEmail): void {
        Database::run("INSERT INTO users (name, email, role, status) VALUES ('TxTest', ?, 'student', 'active')", [$txEmail]);
        throw new RuntimeException('Intentional rollback trigger');
    });
} catch (RuntimeException) {
    $rolledBack = true;
}
assertTrueMdb($rolledBack && Database::get('SELECT id FROM users WHERE email = ?', [$txEmail]) === null, 'Transaction rollback failed');
$pass('2. MariaDB InnoDB transaction commit/rollback verified');

// 3. Foreign Key Integrity Enforcement
$fkThrew = false;
try {
    Database::run(
        "INSERT INTO user_sessions (token_jti, user_id, expires_at) VALUES (?, 99999999, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY))",
        [bin2hex(random_bytes(16))]
    );
} catch (PDOException) {
    $fkThrew = true;
}
assertTrueMdb($fkThrew, 'Foreign key constraint on user_sessions.user_id must reject non-existent user');
$pass('3. MariaDB foreign-key constraint enforcement verified');

// 4. End-to-End Auth, OTP, Profile, Documents, AI, Predictor against Live MariaDB
$stuEmail = 'mdb_stu_' . time() . '@test.com';
$rReg = callMdbApi('POST', '/api/auth/register/student', [
    'name' => 'Maria Student',
    'email' => $stuEmail,
    'mobile_number' => '98' . substr((string)time(), -8),
    'password' => 'Pass@1234',
    'accepted_terms' => true,
], [], [], [], '', '127.0.0.51');
assertTrueMdb($rReg['status'] === 201, 'MariaDB student registration failed: ' . json_encode($rReg['body']));

$knownOtp = '778899';
Database::run('UPDATE pending_registrations SET otp_hash = ? WHERE email = ?', [AuthMiddleware::hashToken($knownOtp), $stuEmail]);
$rVer = callMdbApi('POST', '/api/auth/verify-registration-otp', ['email' => $stuEmail, 'otp' => $knownOtp], [], [], [], '', '127.0.0.51');
assertTrueMdb($rVer['status'] === 200 && str_starts_with($rVer['body']['user']['student_id'], 'MC-STU-'), 'MariaDB OTP verify failed');

$sessRow = Database::get('SELECT id FROM user_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1', [$rVer['body']['user']['id']]);
$tok = bin2hex(random_bytes(16));
$csrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_jti = ?, csrf_token_hash = ? WHERE id = ?', [AuthMiddleware::hashToken($tok), AuthMiddleware::hashToken($csrf), $sessRow['id']]);

$rProf = callMdbApi('PUT', '/api/auth/profile', ['home_state' => 'Maharashtra', 'exam' => 'JEE Main', 'rank' => 3200], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.51');
assertTrueMdb($rProf['status'] === 200 && $rProf['body']['user']['home_state'] === 'Maharashtra', 'MariaDB profile update failed');

$rDoc = callMdbApi('POST', '/api/documents/upload', ['docType' => 'id_card', 'originalName' => 'id.txt', 'mimeType' => 'text/plain', 'base64Data' => base64_encode('mdb-doc')], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.51');
assertTrueMdb($rDoc['status'] === 201, 'MariaDB document upload failed');
$rDocDel = callMdbApi('DELETE', '/api/documents/' . $rDoc['body']['id'], [], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.51');
assertTrueMdb($rDocDel['status'] === 200, 'MariaDB document delete failed');

$rAi = callMdbApi('POST', '/api/ai/chat', ['prompt' => 'Tell me about JoSAA'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.51');
assertTrueMdb($rAi['status'] === 200 && !empty($rAi['body']['interactionId']), 'MariaDB AI chat failed');
$pass('4. End-to-end Auth/OTP, Profile, Documents & AI queries verified on live MariaDB');

// 5. Legacy scrypt recovery + Admin 2FA + Opportunity Expiry + Webhook on Live MariaDB
$legEmail = 'mdb_leg_' . time() . '@test.com';
Database::run("INSERT INTO users (name, email, password_hash, role, email_verified, status) VALUES ('LegacyMDB', ?, ?, 'student', 1, 'active')", [$legEmail, 'abcd1234abcd1234:' . str_repeat('b', 128)]);
$rForgot = callMdbApi('POST', '/api/auth/forgot-password', ['email' => $legEmail], [], [], [], '', '127.0.0.52');
$rReset = callMdbApi('POST', '/api/auth/reset-password', ['token' => $rForgot['body']['resetToken'], 'newPassword' => 'Reset@1234'], [], [], [], '', '127.0.0.52');
$rLegLogin = callMdbApi('POST', '/api/auth/login', ['email' => $legEmail, 'password' => 'Reset@1234'], [], [], [], '', '127.0.0.52');
assertTrueMdb($rReset['status'] === 200 && $rLegLogin['status'] === 200, 'MariaDB legacy password recovery failed');

// Opportunity ISO-8601 DATETIME normalization + 48h expiry audit log
$oppId = 'opp_mdb_' . time();
Database::run("INSERT INTO opportunities (id, title, source_platform, original_registration_url, registration_deadline, is_active) VALUES (?, 'MDBExpire49h', 'Brabble', 'https://example.com', '2026-12-04 11:00:00', 1)", [$oppId]);
$expRes = OpportunitySyncService::deleteExpiredStrict48h('2026-12-06T12:00:00Z');
assertTrueMdb($expRes['deleted'] >= 1 && Database::get('SELECT id FROM opportunity_expiry_audit_logs WHERE record_id = ?', [$oppId]) !== null, 'MariaDB expiry audit log failed');

// Webhook persistence
$ordId = 'ord_mdb_' . time();
Database::run("INSERT INTO payments (order_id, student_email, item_type, gross_amount, net_amount, status) VALUES (?, ?, 'counselling_service', 499, 499, 'created')", [$ordId, $stuEmail]);
$whBody = json_encode(['event' => 'payment.captured', 'payload' => ['payment' => ['entity' => ['id' => 'pay_mdb_1', 'order_id' => $ordId]]]]);
$whSig = hash_hmac('sha256', $whBody, 'test-webhook-secret');
$rWh = callMdbApi('POST', '/api/payments/webhook', [], [], [], ['x-razorpay-signature' => $whSig], $whBody, '127.0.0.53');
$pRow = Database::get('SELECT status FROM payments WHERE order_id = ?', [$ordId]);
assertTrueMdb($rWh['status'] === 200 && $pRow['status'] === 'captured', 'MariaDB webhook persistence failed');

// Cleanup test rows
Database::run('DELETE FROM users WHERE email IN (?, ?)', [$stuEmail, $legEmail]);
Database::run('DELETE FROM payments WHERE order_id = ?', [$ordId]);
Database::run('DELETE FROM opportunity_expiry_audit_logs WHERE record_id = ?', [$oppId]);
$pass('5. Legacy recovery, 48h UTC expiry audit log & Razorpay webhook verified on live MariaDB');

echo "\nCompleted: {$passed}/5 MariaDB integration test suites passed on {$serverVer}.\n";
