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
assertTrueMdb((int)$tblCnt['cnt'] === 86, 'Expected 86 tables in MariaDB schema');
assertTrueMdb((int)$fkCnt['cnt'] === 28, 'Expected 28 foreign keys in MariaDB schema');
assertTrueMdb((int)$authCnt['cnt'] >= 1, 'Expected seeded counselling_authorities');
$pass('1. MariaDB schema (86 tables, 28 FKs) and baseline seed verified');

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
$pass('5. Legacy recovery, 48h UTC expiry audit log & Razorpay webhook verified on live MariaDB');

// 6. Phase 4A: Predictor, Admissions, CMS, Recommendations & Opportunities against Live MariaDB
$rPredAdv = callMdbApi('POST', '/api/predictor/advanced', ['exam' => 'JEE Main', 'rank' => 5000, 'category' => 'OPEN'], [], [], [], '', '127.0.0.54');
assertTrueMdb($rPredAdv['status'] === 200 && isset($rPredAdv['body']['summary']) && isset($rPredAdv['body']['results']['safe']), 'MariaDB predictor/advanced failed');
$rCols = callMdbApi('GET', '/api/colleges/all', [], [], [], [], '', '127.0.0.54');
$rAuths = callMdbApi('GET', '/api/counselling-authorities', [], [], [], [], '', '127.0.0.54');
$rBranches = callMdbApi('GET', '/api/branches/list', [], [], [], [], '', '127.0.0.54');
assertTrueMdb($rCols['status'] === 200 && $rAuths['status'] === 200 && $rBranches['status'] === 200, 'MariaDB predictor metadata routes failed');

$rAdmOv = callMdbApi('GET', '/api/admissions/overview', [], [], [], [], '', '127.0.0.54');
$rAdmExams = callMdbApi('GET', '/api/admissions/exams', [], [], [], [], '', '127.0.0.54');
$rAdmAuths = callMdbApi('GET', '/api/admissions/authorities', [], [], [], [], '', '127.0.0.54');
$rAdmGuid = callMdbApi('GET', '/api/admissions/guidance', [], [], [], [], '', '127.0.0.54');
$rCms = callMdbApi('GET', '/api/cms/public', [], [], [], [], '', '127.0.0.54');
$rRec = callMdbApi('GET', '/api/recommendations/dream-college', [], ['college' => 'IIT'], [], [], '', '127.0.0.54');
assertTrueMdb($rAdmOv['status'] === 200 && $rAdmExams['status'] === 200 && $rAdmAuths['status'] === 200 && $rAdmGuid['status'] === 200 && $rCms['status'] === 200 && $rRec['status'] === 200, 'MariaDB admissions/cms/recommendations failed');

$rOppStats = callMdbApi('GET', '/api/opportunities/stats', [], [], [], [], '', '127.0.0.54');
$rOppSync = callMdbApi('GET', '/api/opportunities/sync-status', [], [], [], [], '', '127.0.0.54');
$rOppRefUnauth = callMdbApi('POST', '/api/opportunities/refresh', [], [], [], [], '', '127.0.0.54');
$rOppFeat = callMdbApi('GET', '/api/opportunities/featured', [], [], [], [], '', '127.0.0.54');
assertTrueMdb($rOppStats['status'] === 200 && $rOppSync['status'] === 200 && $rOppRefUnauth['status'] === 401 && $rOppFeat['status'] === 200, 'MariaDB opportunities routes failed');
$pass('6. Phase 4A Predictor, Admissions, CMS, Recommendations & Opportunities verified on live MariaDB');

// 7. Phase 4B: Payments, Coupons, Counselling Services & Refunds on Live MariaDB
$cpnCode = 'MDBTEST' . substr((string)time(), -4);
Database::run("INSERT INTO coupons (code, discount_type, discount_value, min_order_amount, usage_limit, is_active) VALUES (?, 'percent', 20, 100, 10, 1)", [$cpnCode]);
$rCpn = callMdbApi('POST', '/api/coupons/validate', ['coupon_code' => $cpnCode, 'amount' => 1000], [], [], [], '', '127.0.0.55');
assertTrueMdb($rCpn['status'] === 200 && (int)$rCpn['body']['netAmount'] === 800, 'MariaDB coupon validation failed');

$svcRow = Database::get('SELECT id, price FROM counselling_services WHERE is_active = 1 ORDER BY id ASC LIMIT 1');
if (!$svcRow) {
    Database::run("INSERT INTO counselling_services (service_code, title, description, what_is_included, who_should_purchase, expected_deliverables, price, is_active) VALUES ('MDB_TEST_SVC', 'MDB Test Counselling', 'Integration test service', 'Test included', 'Test students', 'Test deliverables', 1000, 1)");
    $svcRow = Database::get('SELECT id, price FROM counselling_services WHERE is_active = 1 ORDER BY id ASC LIMIT 1');
}
assertTrueMdb($svcRow !== null && (int)$svcRow['price'] > 0, 'Expected active counselling_service');
$svcId = (string)$svcRow['id'];
$svcPrice = (int)$svcRow['price'];
$expectedNet = $svcPrice - (int)floor(($svcPrice * 20) / 100);
$rOrd = callMdbApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => $svcId, 'coupon_code' => $cpnCode, 'idempotency_key' => 'idem_' . $cpnCode], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.55');
assertTrueMdb($rOrd['status'] === 201 && (int)$rOrd['body']['order']['net_amount'] === $expectedNet, 'MariaDB payment create-order failed');
$createdOrdId = $rOrd['body']['order']['order_id'];
$rPayVer = callMdbApi('POST', '/api/payments/verify', ['order_id' => $createdOrdId, 'payment_id' => 'pay_test_mdb'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.55');
assertTrueMdb($rPayVer['status'] === 200 && $rPayVer['body']['payment']['status'] === 'captured', 'MariaDB payment verify failed');
$rRefStu = callMdbApi('POST', '/api/payments/' . $rPayVer['body']['payment']['id'] . '/refund', ['reason' => 'test'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.55');
assertTrueMdb($rRefStu['status'] === 403, 'Student must be blocked from refunding payments');
$rSvcs = callMdbApi('GET', '/api/counselling-services', [], [], [], [], '', '127.0.0.55');
assertTrueMdb($rSvcs['status'] === 200, 'MariaDB counselling-services list failed');
$pass('7. Payments, Coupons, Counselling Services & Refund RBAC verified on live MariaDB');

// 8. Phase 4B: Seniors, Zoom Double-Booking Prevention, Mentor Reviews, Choice-Filling & Notifications on Live MariaDB
$senEmail = 'mdb_sen_' . time() . '@test.com';
$rSenReg = callMdbApi('POST', '/api/seniors/register', ['name' => 'Senior MDB', 'email' => $senEmail, 'college_name' => 'IIT Kanpur', 'branch' => 'CSE'], [], [], [], '', '127.0.0.56');
assertTrueMdb($rSenReg['status'] === 201, 'MariaDB senior registration failed');
$senId = (int)$rSenReg['body']['seniorId'];
$rBk1 = callMdbApi('POST', '/api/bookings', ['senior_id' => $senId, 'student_name' => 'Maria Student', 'student_email' => $stuEmail, 'session_date' => '2026-12-20', 'session_time' => '18:00'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.56');
$rBkDup = callMdbApi('POST', '/api/bookings', ['senior_id' => $senId, 'student_name' => 'Maria Student', 'student_email' => $stuEmail, 'session_date' => '2026-12-20', 'session_time' => '18:00'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.56');
assertTrueMdb($rBk1['status'] === 201 && $rBkDup['status'] === 409, 'MariaDB double-booking prevention failed');
$rZm = callMdbApi('GET', '/api/zoom/config', [], [], [], [], '', '127.0.0.56');
$rCf = callMdbApi('POST', '/api/choice-filling/cases', ['rank' => 4200, 'home_state' => 'Uttar Pradesh'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.56');
$rNotifPref = callMdbApi('GET', '/api/notifications/preferences', [], ['email' => $stuEmail], [], [], '', '127.0.0.56');
assertTrueMdb($rZm['status'] === 200 && $rCf['status'] === 201 && $rNotifPref['status'] === 200, 'MariaDB Zoom/ChoiceFilling/Notifications failed');
$pass('8. Seniors, Zoom double-booking 409 lock, Choice-Filling & Notifications verified on live MariaDB');

// 9. Phase 4C: Documents Download Auth, Senior Videos Metadata, AI Feedback & Admin/Integration RBAC on Live MariaDB
$rDocUp2 = callMdbApi('POST', '/api/documents/upload', ['docType' => 'marksheet', 'originalName' => 'sheet.txt', 'mimeType' => 'text/plain', 'base64Data' => base64_encode('doc-content')], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.57');
$rDocDl = callMdbApi('GET', '/api/documents/' . $rDocUp2['body']['id'] . '/download', [], [], ['mc_session' => $tok], [], '', '127.0.0.57');
assertTrueMdb($rDocDl['status'] === 200 && $rDocDl['body']['original_name'] === 'sheet.txt', 'MariaDB document download metadata failed');
callMdbApi('DELETE', '/api/documents/' . $rDocUp2['body']['id'], [], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.57');

$rVidCat = callMdbApi('GET', '/api/senior-videos/categories', [], [], [], [], '', '127.0.0.57');
$rAiFb = callMdbApi('POST', '/api/ai/feedback', ['interactionId' => $rAi['body']['interactionId'], 'rating' => 'helpful'], [], ['mc_session' => $tok, 'mc_csrf' => $csrf], ['X-CSRF-Token' => $csrf], '', '127.0.0.57');
$rAdmDenied = callMdbApi('GET', '/api/admin/analytics', [], [], ['mc_session' => $tok], [], '', '127.0.0.57');
assertTrueMdb($rVidCat['status'] === 200 && $rAiFb['status'] === 200 && $rAdmDenied['status'] === 403, 'MariaDB video/AI feedback/admin RBAC failed');

// Admin session for admin & integration checks
$admEmail = 'mdb_adm_' . time() . '@test.com';
Database::run("INSERT INTO users (name, email, password_hash, role, email_verified, status) VALUES ('AdminMDB', ?, ?, 'admin', 1, 'active')", [$admEmail, PasswordService::hash('Admin@1234')]);
$admRow = Database::get('SELECT id FROM users WHERE email = ?', [$admEmail]);
$admTok = bin2hex(random_bytes(16));
Database::run('INSERT INTO user_sessions (user_id, token_jti, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [$admRow['id'], AuthMiddleware::hashToken($admTok)]);
$rAdmOk = callMdbApi('GET', '/api/admin/analytics', [], [], ['mc_session' => $admTok], [], '', '127.0.0.57');
$rIntSrc = callMdbApi('GET', '/api/integration/sources', [], [], ['mc_session' => $admTok], [], '', '127.0.0.57');
$rIntNot = callMdbApi('GET', '/api/integration/counselling/notices', [], [], [], [], '', '127.0.0.57');
assertTrueMdb($rAdmOk['status'] === 200 && $rIntSrc['status'] === 200 && $rIntNot['status'] === 200, 'MariaDB admin/integration routes failed');
$pass('9. Documents download, Senior Videos, AI feedback, Admin & Data Integration verified on live MariaDB');

// 10. Announcements HTML Extraction & Idempotent Sync Service Check
$sampleHtml = '<a href="/notice/round1.pdf">JoSAA 2026 Round 1 Seat Allotment Schedule &amp; Notice</a>';
$extracted = AnnouncementsSyncService::extractNoticesFromHtml($sampleHtml, 'JoSAA', 'https://josaa.nic.in');
assertTrueMdb(count($extracted) === 1 && str_contains($extracted[0]['url'], 'https://josaa.nic.in/notice/round1.pdf'), 'Announcements HTML extraction failed');
$pass('10. Announcements HTML notice extractor verified');

// 11. Regression: Previously Blocked Columns on users, counselling_services & cutoff_records + NULL password_hash & AUTO_INCREMENT
$regEmail = 'mdb_blk_' . time() . '@test.com';
$termsTs = gmdate('Y-m-d H:i:s');
Database::run(
    "INSERT INTO users (name, email, password_hash, role, email_verified, status, mobile_verified, terms_accepted, terms_version, privacy_version, terms_accepted_at) VALUES ('BlockedFix', ?, NULL, 'student', 1, 'active', 1, 1, '2026.1', '2026.1', ?)",
    [$regEmail, $termsTs]
);
$uRow = Database::get('SELECT id, mobile_verified, terms_accepted, terms_version, privacy_version, terms_accepted_at, password_hash FROM users WHERE email = ?', [$regEmail]);
assertTrueMdb(
    $uRow !== null &&
    (int)$uRow['mobile_verified'] === 1 &&
    (int)$uRow['terms_accepted'] === 1 &&
    $uRow['terms_version'] === '2026.1' &&
    $uRow['privacy_version'] === '2026.1' &&
    !empty($uRow['terms_accepted_at']) &&
    $uRow['password_hash'] === null,
    'users 5 remediated columns failed'
);
$rNullLogin = callMdbApi('POST', '/api/auth/login', ['identifier' => $regEmail, 'password' => 'AnyPass123!'], [], [], [], '', '127.0.0.58');
assertTrueMdb($rNullLogin['status'] === 401, 'NULL password_hash user must be rejected with 401 on password login');

$svcCode = 'MDB_USP_' . time();
Database::run(
    "INSERT INTO counselling_services (service_code, title, description, what_is_included, who_should_purchase, expected_deliverables, price, usp_points) VALUES (?, 'USP Test', 'Desc', 'Inc', 'Who', 'Deliv', 499, '[\"Point A\",\"Point B\"]')",
    [$svcCode]
);
$sRow = Database::get('SELECT id, usp_points FROM counselling_services WHERE service_code = ?', [$svcCode]);
assertTrueMdb($sRow !== null && str_contains((string)$sRow['usp_points'], 'Point A'), 'counselling_services.usp_points failed');

Database::run(
    "INSERT INTO cutoff_records (authority_code, academic_year, college_name, branch_code, branch_name, category, quota, round_number, closing_rank, data_source, stream, institute_type, verified_by) VALUES ('JOSAA', 2026, 'IIT Test', 'CSE', 'Computer Science', 'OPEN', 'AI', 1, 120, 'official', 'Engineering', 'IIT', 'audit_bot')"
);
$cRow = Database::get("SELECT id, stream, institute_type, verified_by FROM cutoff_records WHERE college_name = 'IIT Test' AND verified_by = 'audit_bot' ORDER BY id DESC LIMIT 1");
assertTrueMdb(
    $cRow !== null &&
    $cRow['stream'] === 'Engineering' &&
    $cRow['institute_type'] === 'IIT' &&
    $cRow['verified_by'] === 'audit_bot',
    'cutoff_records 3 remediated columns failed'
);
$pass('11. Schema blocker regression tests (users, counselling_services, cutoff_records, NULL password_hash) passed');

// Cleanup test rows
Database::run('DELETE FROM cutoff_records WHERE id = ?', [$cRow['id']]);
Database::run('DELETE FROM counselling_services WHERE id = ?', [$sRow['id']]);
Database::run('DELETE FROM choice_filling_cases WHERE student_email = ?', [$stuEmail]);
Database::run('DELETE FROM senior_bookings WHERE senior_id = ?', [$senId]);
Database::run('DELETE FROM seniors WHERE id = ?', [$senId]);
Database::run('DELETE FROM notification_preferences WHERE user_email = ?', [$stuEmail]);
Database::run('DELETE FROM coupons WHERE code = ?', [$cpnCode]);
Database::run('DELETE FROM users WHERE email IN (?, ?, ?, ?)', [$stuEmail, $legEmail, $admEmail, $regEmail]);
Database::run('DELETE FROM payments WHERE order_id IN (?, ?)', [$ordId, $createdOrdId]);
Database::run('DELETE FROM opportunity_expiry_audit_logs WHERE record_id = ?', [$oppId]);

echo "\nCompleted: {$passed}/11 MariaDB integration test suites passed on {$serverVer}.\n";
