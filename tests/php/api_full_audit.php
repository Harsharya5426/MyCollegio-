<?php
declare(strict_types=1);

/**
 * Full 226-Endpoint Functional Audit Runner against isolated 10.4.32-MariaDB.
 */

$privateRoot = dirname(__DIR__, 2) . '/php-app/private';
require_once $privateRoot . '/core/Router.php';
Router::loadCore();

Response::$testMode = true;

$_ENV['DB_HOST'] = getenv('TEST_DB_HOST') ?: '127.0.0.1';
$_ENV['DB_PORT'] = getenv('TEST_DB_PORT') ?: '3307';
$_ENV['DB_NAME'] = getenv('TEST_DB_NAME') ?: 'mycollegio_test';
$_ENV['DB_USER'] = getenv('TEST_DB_USER') ?: 'root';
$_ENV['DB_PASS'] = getenv('TEST_DB_PASS') !== false ? (string)getenv('TEST_DB_PASS') : '';
$_ENV['NODE_ENV'] = 'test';
$_ENV['EMAIL_PROVIDER'] = 'mock';
$_ENV['PAYMENT_PROVIDER'] = 'mock';
$_ENV['PAYMENT_WEBHOOK_SECRET'] = 'test-webhook-secret';
$_ENV['CRON_SECRET'] = 'test-cron-secret-123456';
$_ENV['ADMIN_PASSCODE'] = 'test-admin-passcode-999';
$_ENV['APP_SECRET'] = 'test-app-secret-at-least-32-characters-long';
$_ENV['GEMINI_API_KEY'] = '';

// Mock outbound HTTP so no external network calls occur during audit
HttpClient::$mockHandler = static function (string $method, string $url): array {
    if (str_contains($url, 'api.razorpay.com')) {
        return ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'rzp_audit_' . bin2hex(random_bytes(3)), 'status' => 'processed']), 'error' => null];
    }
    return ['ok' => true, 'status' => 200, 'body' => json_encode(['items' => [], 'data' => [], 'events' => []]), 'error' => null];
};

// Clear rate limits
$rlDir = $privateRoot . '/logs/ratelimit';
if (is_dir($rlDir)) {
    foreach (glob($rlDir . '/*.json') ?: [] as $f) {
        @unlink($f);
    }
}

Database::resetForTests();
Database::connect();

// Helper to dispatch Router
function hit(
    string $method,
    string $path,
    array $body = [],
    array $query = [],
    array $cookies = [],
    array $headers = [],
    string $rawBody = '',
    ?string $ip = null
): array {
    static $seq = 0;
    $seq++;
    if ($ip === null) {
        $ip = '127.0.' . (int)floor($seq / 250) . '.' . (($seq % 250) + 1);
    }
    try {
        ob_start();
        Router::dispatch($method, $path, $query, $body, $rawBody, $cookies, $headers, ['REMOTE_ADDR' => $ip]);
        $extraOut = ob_get_clean();
        return ['status' => 200, 'body' => ['raw' => $extraOut], 'extraOut' => $extraOut];
    } catch (ResponseSentException $e) {
        $extraOut = ob_get_clean();
        return ['status' => $e->statusCode, 'body' => $e->payload, 'extraOut' => $extraOut];
    } catch (Throwable $e) {
        $extraOut = ob_get_clean();
        return ['status' => 500, 'body' => ['error' => $e->getMessage(), 'trace' => $e->getFile() . ':' . $e->getLine()], 'extraOut' => $extraOut];
    }
}

// Create isolated audit users & sessions
$sfx = bin2hex(random_bytes(4));
$mkUser = static function (string $role, string $email) use ($sfx): array {
    Database::run(
        "INSERT INTO users (name, username, email, password_hash, role, email_verified, status, approval_status) VALUES (?, ?, ?, ?, ?, 1, 'active', 'approved')",
        ['Audit ' . $role, 'audit_' . $role . '_' . $sfx, $email, PasswordService::hash('AuditPass@123'), $role]
    );
    $u = Database::get('SELECT * FROM users WHERE email = ?', [$email]);
    $tok = bin2hex(random_bytes(16));
    $csrf = bin2hex(random_bytes(16));
    Database::run(
        'INSERT INTO user_sessions (token_jti, user_id, revoked, expires_at, last_activity_at, csrf_token_hash) VALUES (?, ?, 0, ?, ?, ?)',
        [AuthMiddleware::hashToken($tok), $u['id'], gmdate('Y-m-d H:i:s', time() + 7200), gmdate('Y-m-d H:i:s'), AuthMiddleware::hashToken($csrf)]
    );
    return ['user' => $u, 'cookies' => ['mc_session' => $tok, 'mc_csrf' => $csrf], 'headers' => ['X-CSRF-Token' => $csrf]];
};

$stu = $mkUser('student', "audit_stu_{$sfx}@test.com");
$sen = $mkUser('senior', "audit_sen_{$sfx}@test.com");
$adm = $mkUser('super_admin', "audit_adm_{$sfx}@test.com");
$cns = $mkUser('counsellor', "audit_cns_{$sfx}@test.com");

// Ensure student_profiles & admin_profiles exist
Database::run('INSERT IGNORE INTO student_profiles (user_id, full_name, student_id, email, mobile_number) VALUES (?, ?, ?, ?, ?)', [$stu['user']['id'], 'Audit Student', 'MC-STU-' . $sfx, $stu['user']['email'], '9876543210']);
Database::run('INSERT IGNORE INTO admin_profiles (user_id, username, full_name, email) VALUES (?, ?, ?, ?)', [$adm['user']['id'], $adm['user']['username'], 'Audit Admin', $adm['user']['email']]);

// Seed entities needed by routes
Database::run(
    "INSERT INTO seniors (user_id, name, email, college_name, branch, year_of_study, session_price, is_verified, status) VALUES (?, 'Audit Senior', ?, 'IIT Bombay', 'CSE', '4th', 199, 1, 'approved')",
    [$sen['user']['id'], $sen['user']['email']]
);
$seniorId = (int)Database::get('SELECT id FROM seniors WHERE email = ?', [$sen['user']['email']])['id'];

$svcRow = Database::get('SELECT id FROM counselling_services WHERE is_active = 1 ORDER BY id ASC LIMIT 1');
if (!$svcRow) {
    Database::run("INSERT INTO counselling_services (service_code, title, description, what_is_included, who_should_purchase, expected_deliverables, price, is_active) VALUES (?, 'Audit Service', 'Desc', 'Inc', 'Who', 'Deliv', 500, 1)", ['AUDIT_SVC_' . $sfx]);
    $svcRow = Database::get('SELECT id FROM counselling_services WHERE is_active = 1 ORDER BY id ASC LIMIT 1');
}
$svcId = (int)$svcRow['id'];

$oppId = 'audit_opp_' . $sfx;
Database::run(
    "INSERT INTO opportunities (id, title, organizer, opportunity_type, source_platform, original_registration_url, registration_deadline, registration_status, is_active) VALUES (?, 'Audit Hack', 'IITD', 'Hackathon', 'unstop', 'https://example.com/hack', '2027-12-31', 'Open', 1)",
    [$oppId]
);

$examRow = Database::get('SELECT exam_code FROM entrance_exams LIMIT 1');
if (!$examRow) {
    Database::run("INSERT INTO entrance_exams (exam_code, name, conducting_body, category, level, official_website, is_active) VALUES (?, 'JEE Audit', 'NTA', 'Engineering', 'National', 'https://jeemain.nta.nic.in', 1)", ['JEE_A_' . $sfx]);
    $examRow = Database::get('SELECT exam_code FROM entrance_exams LIMIT 1');
}
$examId = (string)$examRow['exam_code'];

$authRow = Database::get('SELECT code FROM counselling_authorities LIMIT 1');
$authCode = (string)($authRow['code'] ?? 'JoSAA');

$uniRow = Database::get('SELECT university_code FROM university_admissions LIMIT 1');
if (!$uniRow) {
    Database::run("INSERT INTO university_admissions (university_code, university_name, state, university_type, official_website, admission_portal_url) VALUES (?, 'Audit Univ', 'Delhi', 'Central', 'https://example.edu', 'https://example.edu/adm')", ['AU_' . $sfx]);
    $uniRow = Database::get('SELECT university_code FROM university_admissions LIMIT 1');
}
$uniId = (string)$uniRow['university_code'];

$colRow = Database::get('SELECT id FROM colleges LIMIT 1');
if (!$colRow) {
    Database::run("INSERT INTO colleges (name, state) VALUES ('Audit College', 'Delhi')");
    $colRow = Database::get('SELECT id FROM colleges LIMIT 1');
}
$colId = (string)$colRow['id'];

// Results recorder
$results = [];
$record = static function (string $method, string $route, array $res, array $allowedStatuses, string $notes = '') use (&$results): void {
    $ok = in_array($res['status'], $allowedStatuses, true) && empty($res['extraOut']);
    $results["{$method} {$route}"] = [
        'method' => $method,
        'route' => $route,
        'status' => $ok ? 'PASS' : 'FAIL',
        'httpStatus' => $res['status'],
        'expected' => $allowedStatuses,
        'notes' => $notes,
        'error' => $ok ? null : ($res['body']['error'] ?? $res['extraOut'] ?? json_encode($res['body'])),
    ];
};

$sC = $stu['cookies']; $sH = $stu['headers'];
$nC = $sen['cookies']; $nH = $sen['headers'];
$aC = $adm['cookies']; $aH = $adm['headers'];
$cC = $cns['cookies']; $cH = $cns['headers'];

// --- MODULE 1: PlatformController ---
$record('GET', '/api/health', hit('GET', '/api/health'), [200]);
$record('GET', '/api/public/stats', hit('GET', '/api/public/stats'), [200]);
$record('GET', '/api/announcements', hit('GET', '/api/announcements'), [200]);
$whBody = json_encode(['event' => 'ping']);
$whSig = hash_hmac('sha256', $whBody, $_ENV['PAYMENT_WEBHOOK_SECRET']);
$record('POST', '/api/payments/webhook', hit('POST', '/api/payments/webhook', [], [], [], ['X-Razorpay-Signature' => $whSig], $whBody), [200]);
$record('GET', '/api/payments/history', hit('GET', '/api/payments/history', [], [], $sC), [200]);
$record('GET', '/api/admin/monitoring', hit('GET', '/api/admin/monitoring', [], [], $aC), [200]);

// --- MODULE 2: AuthController ---
$record('GET', '/api/auth/csrf', hit('GET', '/api/auth/csrf'), [200]);
$regEmail = "audit_reg_{$sfx}@test.com";
$regRes = hit('POST', '/api/auth/register', ['name' => 'Reg User', 'email' => $regEmail, 'phone' => '91' . substr((string)time(), -8), 'password' => 'Pass@1234', 'termsAccepted' => true]);
$record('POST', '/api/auth/register', $regRes, [201]);
$regStuEmail = "audit_regstu_{$sfx}@test.com";
$record('POST', '/api/auth/register/student', hit('POST', '/api/auth/register/student', ['name' => 'Reg Stu', 'email' => $regStuEmail, 'phone' => '92' . substr((string)time(), -8), 'password' => 'Pass@1234', 'termsAccepted' => true]), [201]);
$regMenEmail = "audit_regmen_{$sfx}@test.com";
$record('POST', '/api/auth/register/mentor', hit('POST', '/api/auth/register/mentor', ['name' => 'Reg Men', 'email' => $regMenEmail, 'phone' => '93' . substr((string)time(), -8), 'password' => 'Pass@1234', 'college' => 'IITD', 'termsAccepted' => true]), [201]);
$record('POST', '/api/auth/register/admin', hit('POST', '/api/auth/register/admin', ['email' => 'x@y.com']), [403]);
Database::run('UPDATE pending_registrations SET otp_hash = ?, last_sent_at = ? WHERE email = ?', [AuthMiddleware::hashToken('123456'), gmdate('Y-m-d H:i:s', time() - 120), $regStuEmail]);
$record('POST', '/api/auth/resend-registration-otp', hit('POST', '/api/auth/resend-registration-otp', ['email' => $regStuEmail]), [200]);
Database::run('UPDATE pending_registrations SET otp_hash = ? WHERE email = ?', [AuthMiddleware::hashToken('654321'), $regStuEmail]);
$record('POST', '/api/auth/verify-registration-otp', hit('POST', '/api/auth/verify-registration-otp', ['email' => $regStuEmail, 'otp' => '654321']), [200]);
$unverEmail = "audit_unver_{$sfx}@test.com";
Database::run("INSERT INTO users (name, email, password_hash, role, email_verified, status) VALUES ('Unver', ?, ?, 'student', 0, 'active')", [$unverEmail, PasswordService::hash('Pass@1234')]);
$record('POST', '/api/auth/resend-verification', hit('POST', '/api/auth/resend-verification', ['email' => $unverEmail]), [200]);
Database::run('UPDATE email_verification_tokens SET otp_hash = ? WHERE email = ?', [AuthMiddleware::hashToken('112233'), $unverEmail]);
$record('POST', '/api/auth/verify-email', hit('POST', '/api/auth/verify-email', ['email' => $unverEmail, 'otp' => '112233']), [200]);
$record('POST', '/api/auth/forgot-password', hit('POST', '/api/auth/forgot-password', ['email' => $unverEmail]), [200]);
$fpTok = 'rst_tok_' . $sfx;
Database::run('UPDATE password_reset_tokens SET token_hash = ? WHERE email = ?', [AuthMiddleware::hashToken($fpTok), $unverEmail]);
$record('POST', '/api/auth/reset-password', hit('POST', '/api/auth/reset-password', ['token' => $fpTok, 'newPassword' => 'NewPass@1234']), [200]);
$record('POST', '/api/auth/login', hit('POST', '/api/auth/login', ['email' => $unverEmail, 'password' => 'NewPass@1234']), [200]);
$rAdmLog = hit('POST', '/api/auth/admin/login', ['email' => $adm['user']['email'], 'password' => 'AuditPass@123']);
$record('POST', '/api/auth/admin/login', $rAdmLog, [200]);
$chId = (string)($rAdmLog['body']['challengeId'] ?? '');
if ($chId !== '') {
    Database::run('UPDATE two_factor_challenges SET otp_hash = ? WHERE challenge_id = ?', [AuthMiddleware::hashToken('778899'), $chId]);
}
$record('POST', '/api/auth/admin/verify-2fa', hit('POST', '/api/auth/admin/verify-2fa', ['challengeId' => $chId, 'otp' => '778899']), [200]);
$record('POST', '/api/auth/demo-login', hit('POST', '/api/auth/demo-login', ['email' => $regStuEmail]), [200]);
$record('GET', '/api/auth/me', hit('GET', '/api/auth/me', [], [], $sC), [200]);
$record('GET', '/api/auth/profile', hit('GET', '/api/auth/profile', [], [], $sC), [200]);
$record('PUT', '/api/auth/profile', hit('PUT', '/api/auth/profile', ['name' => 'Audit Student Updated'], [], $sC, $sH), [200]);
$record('PATCH', '/api/auth/profile', hit('PATCH', '/api/auth/profile', ['home_state' => 'Delhi'], [], $sC, $sH), [200]);
$record('PUT', '/api/auth/dream-college', hit('PUT', '/api/auth/dream-college', ['dream_college' => 'IIT Delhi'], [], $sC, $sH), [200]);
$upUser = $mkUser('student', "audit_up_{$sfx}@test.com");
$record('POST', '/api/auth/role-upgrade', hit('POST', '/api/auth/role-upgrade', ['role' => 'admin', 'passcode' => $_ENV['ADMIN_PASSCODE']], [], $upUser['cookies'], $upUser['headers']), [200]);
$delUser = $mkUser('student', "audit_del_{$sfx}@test.com");
$record('DELETE', '/api/auth/account', hit('DELETE', '/api/auth/account', [], [], $delUser['cookies'], $delUser['headers']), [200]);
$loUser = $mkUser('student', "audit_lo_{$sfx}@test.com");
$record('POST', '/api/auth/logout', hit('POST', '/api/auth/logout', [], [], $loUser['cookies'], $loUser['headers']), [200]);

// --- MODULE 3: PredictorController ---
$record('POST', '/api/predictor/advanced', hit('POST', '/api/predictor/advanced', ['exam' => 'JEE_MAIN', 'rank' => 1500, 'category' => 'OPEN']), [200]);
$record('POST', '/api/predictor/predict', hit('POST', '/api/predictor/predict', ['exam' => 'JEE_MAIN', 'rank' => 1500, 'category' => 'OPEN']), [200]);
$record('POST', '/api/predict', hit('POST', '/api/predict', ['exam' => 'JEE_MAIN', 'rank' => 1500, 'category' => 'OPEN']), [200]);
$record('GET', '/api/predictor/history', hit('GET', '/api/predictor/history', [], ['college_name' => 'IIT Delhi'], $sC), [200]);
$record('GET', '/api/colleges/compare', hit('GET', '/api/colleges/compare', [], ['ids' => $colId]), [200]);
$record('GET', '/api/colleges/all', hit('GET', '/api/colleges/all'), [200]);
$record('GET', '/api/counselling-authorities', hit('GET', '/api/counselling-authorities'), [200]);
$record('GET', '/api/branches/list', hit('GET', '/api/branches/list'), [200]);
$rSaveCol = hit('POST', '/api/colleges/saved', ['college_name' => 'IIT Delhi', 'branch_name' => 'CSE'], [], $sC, $sH);
$record('POST', '/api/colleges/saved', $rSaveCol, [200, 201]);
$record('GET', '/api/colleges/saved', hit('GET', '/api/colleges/saved', [], [], $sC), [200]);
$savedColId = (int)(Database::get('SELECT id FROM saved_colleges WHERE student_email = ? ORDER BY id DESC LIMIT 1', [$stu['user']['email']])['id'] ?? 1);
$record('DELETE', '/api/colleges/saved/:param', hit('DELETE', "/api/colleges/saved/{$savedColId}", [], [], $sC, $sH), [200]);

// --- MODULE 4: AdmissionsController ---
$record('GET', '/api/admissions/overview', hit('GET', '/api/admissions/overview'), [200]);
$record('GET', '/api/admissions/exams', hit('GET', '/api/admissions/exams'), [200]);
$record('GET', '/api/admissions/exams/:param', hit('GET', "/api/admissions/exams/{$examId}"), [200]);
$record('GET', '/api/admissions/authorities', hit('GET', '/api/admissions/authorities'), [200]);
$record('GET', '/api/admissions/authorities/:param', hit('GET', "/api/admissions/authorities/{$authCode}"), [200]);
$record('GET', '/api/admissions/processes', hit('GET', '/api/admissions/processes'), [200]);
$record('GET', '/api/admissions/schedules', hit('GET', '/api/admissions/schedules'), [200]);
$record('GET', '/api/admissions/notices', hit('GET', '/api/admissions/notices'), [200]);
$record('GET', '/api/admissions/cutoffs', hit('GET', '/api/admissions/cutoffs'), [200]);
$record('GET', '/api/admissions/universities', hit('GET', '/api/admissions/universities'), [200]);
$record('GET', '/api/admissions/universities/:param', hit('GET', "/api/admissions/universities/{$uniId}"), [200]);
$record('GET', '/api/admissions/documents', hit('GET', '/api/admissions/documents'), [200]);
$record('GET', '/api/admissions/guidance', hit('GET', '/api/admissions/guidance'), [200]);
$record('GET', '/api/cms/public', hit('GET', '/api/cms/public'), [200]);
$record('GET', '/api/recommendations/dream-college', hit('GET', '/api/recommendations/dream-college', [], [], $sC), [200]);

// --- MODULE 5: AiController ---
$rAiConv = hit('POST', '/api/ai/conversations', ['title' => 'Audit Chat'], [], $sC, $sH);
$record('POST', '/api/ai/conversations', $rAiConv, [200, 201]);
$record('GET', '/api/ai/conversations', hit('GET', '/api/ai/conversations', [], [], $sC), [200]);
$convId = (string)($rAiConv['body']['conversation']['id'] ?? $rAiConv['body']['id'] ?? (Database::get('SELECT id FROM chat_conversations ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/ai/conversations/:param', hit('GET', "/api/ai/conversations/{$convId}", [], [], $sC), [200]);
$record('POST', '/api/ai/chat', hit('POST', '/api/ai/chat', ['message' => 'What is JoSAA cutoff for IIT Delhi?'], [], $sC, $sH), [200]);
$record('POST', '/api/chat', hit('POST', '/api/chat', ['message' => 'Tell me about NIT Trichy'], [], $sC, $sH), [200]);
$record('POST', '/api/ai/counselling', hit('POST', '/api/ai/counselling', ['message' => 'JoSAA counselling steps'], [], $sC, $sH), [200]);
$record('POST', '/api/ai/hackathon', hit('POST', '/api/ai/hackathon', ['message' => 'Upcoming hackathons'], [], $sC, $sH), [200]);
$aiIntId = (int)(Database::get('SELECT id FROM ai_interactions ORDER BY id DESC LIMIT 1')['id'] ?? 1);
$record('POST', '/api/ai/feedback', hit('POST', '/api/ai/feedback', ['interaction_id' => $aiIntId, 'rating' => 5], [], $sC, $sH), [200]);
$record('DELETE', '/api/ai/conversations/:param', hit('DELETE', "/api/ai/conversations/{$convId}", [], [], $sC, $sH), [200]);

// --- MODULE 6: Opportunities & Hackathons ---
foreach (['/api/opportunities', '/api/competitions'] as $pfx) {
    $record('GET', "{$pfx}/stats", hit('GET', "{$pfx}/stats"), [200]);
    $record('GET', "{$pfx}/sync-status", hit('GET', "{$pfx}/sync-status"), [200]);
    $record('POST', "{$pfx}/refresh", hit('POST', "{$pfx}/refresh", [], [], $aC, $aH), [200]);
    $record('GET', "{$pfx}/suggestions", hit('GET', "{$pfx}/suggestions", [], ['q' => 'Audit']), [200]);
    $record('GET', "{$pfx}/featured", hit('GET', "{$pfx}/featured"), [200]);
    $record('GET', "{$pfx}/recommended", hit('GET', "{$pfx}/recommended", [], [], $sC), [200]);
    $record('GET', "{$pfx}/student/saved", hit('GET', "{$pfx}/student/saved", [], [], $sC), [200]);
    $record('GET', $pfx, hit('GET', $pfx), [200]);
    $record('GET', "{$pfx}/:param", hit('GET', "{$pfx}/{$oppId}"), [200]);
    $record('POST', "{$pfx}/:param/save", hit('POST', "{$pfx}/{$oppId}/save", [], [], $sC, $sH), [200, 201]);
    $record('DELETE', "{$pfx}/:param/save", hit('DELETE', "{$pfx}/{$oppId}/save", [], [], $sC, $sH), [200]);
}
$rAdmHack = hit('POST', '/api/admin/hackathons', ['title' => 'Adm Hack ' . $sfx, 'organizer' => 'IIT', 'registration_deadline' => '2027-12-31', 'registration_url' => 'https://example.com/ah'], [], $aC, $aH);
$record('POST', '/api/admin/hackathons', $rAdmHack, [200, 201]);
$admHackId = (int)($rAdmHack['body']['id'] ?? (Database::get('SELECT id FROM hackathons ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/hackathons', hit('GET', '/api/hackathons'), [200]);
$record('GET', '/api/hackathons/saved', hit('GET', '/api/hackathons/saved', [], [], $sC), [200]);
$record('GET', '/api/hackathons/:param', hit('GET', "/api/hackathons/{$admHackId}"), [200]);
$record('POST', '/api/hackathons/save', hit('POST', '/api/hackathons/save', ['email' => $stu['user']['email'], 'hackathon_id' => $admHackId], [], $sC, $sH), [200, 201]);
$record('POST', '/api/hackathons/submit', hit('POST', '/api/hackathons/submit', ['title' => 'User Hack ' . $sfx, 'organizer' => 'Club', 'registration_deadline' => '2027-12-31', 'registration_url' => 'https://example.com/u'], [], $sC, $sH), [200, 201]);
$record('GET', '/api/announcements/refresh', hit('GET', '/api/announcements/refresh', [], [], $aC), [200]);
$record('POST', '/api/announcements/refresh', hit('POST', '/api/announcements/refresh', [], [], $aC, $aH), [200]);
$record('POST', '/api/admin/hackathons/sync', hit('POST', '/api/admin/hackathons/sync', [], [], $aC, $aH), [200]);
$record('GET', '/api/admin/hackathons/pending', hit('GET', '/api/admin/hackathons/pending', [], [], $aC), [200]);
$record('POST', '/api/admin/hackathons/:param/moderate', hit('POST', "/api/admin/hackathons/{$admHackId}/moderate", ['verification_status' => 'verified'], [], $aC, $aH), [200]);
$record('DELETE', '/api/admin/hackathons/:param', hit('DELETE', "/api/admin/hackathons/{$admHackId}", [], [], $aC, $aH), [200]);
$record('POST', '/api/admin/opportunities/:param/status', hit('POST', "/api/admin/opportunities/{$oppId}/status", ['is_active' => 1], [], $aC, $aH), [200]);
$record('GET', '/api/admin/sync/providers', hit('GET', '/api/admin/sync/providers', [], [], $aC), [200]);
$record('POST', '/api/admin/sync/providers/:param', hit('POST', '/api/admin/sync/providers/unstop', [], [], $aC, $aH), [200]);
$record('GET', '/api/admin/sync/expiry-logs', hit('GET', '/api/admin/sync/expiry-logs', [], [], $aC), [200]);
$record('POST', '/api/admin/sync/opportunities', hit('POST', '/api/admin/sync/opportunities', [], [], $aC, $aH), [200]);
$record('GET', '/api/cron/sync-opportunities', hit('GET', '/api/cron/sync-opportunities', [], [], [], ['X-Cron-Secret' => $_ENV['CRON_SECRET']]), [200]);
$record('POST', '/api/cron/sync-opportunities', hit('POST', '/api/cron/sync-opportunities', [], [], [], ['X-Cron-Secret' => $_ENV['CRON_SECRET']]), [200]);

// --- MODULE 7: PaymentsController ---
$auditCpn = 'AUDCPN' . $sfx;
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES (?, 'percent', 10, 5, 0, 5, 1)", [$auditCpn]);
$record('POST', '/api/coupons/validate', hit('POST', '/api/coupons/validate', ['coupon_code' => $auditCpn, 'amount' => 500], [], $sC, $sH), [200]);
$rOrd1 = hit('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => (string)$svcId, 'coupon_code' => $auditCpn], [], $sC, $sH);
$record('POST', '/api/payments/create-order', $rOrd1, [201]);
$ordId1 = (string)($rOrd1['body']['order']['order_id'] ?? '');
$record('POST', '/api/payments/verify', hit('POST', '/api/payments/verify', ['order_id' => $ordId1, 'payment_id' => 'pay_aud_1'], [], $sC, $sH), [200]);
$payDbId1 = (int)(Database::get('SELECT id FROM payments WHERE order_id = ?', [$ordId1])['id'] ?? 0);
$rOrdCan = hit('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => (string)$svcId], [], $sC, $sH);
$record('POST', '/api/payments/cancel', hit('POST', '/api/payments/cancel', ['order_id' => $rOrdCan['body']['order']['order_id'] ?? ''], [], $sC, $sH), [200]);
$record('GET', '/api/payments/reconciliations', hit('GET', '/api/payments/reconciliations', [], [], $aC), [200]);
$record('POST', '/api/payments/:param/refund', hit('POST', "/api/payments/{$payDbId1}/refund", ['reason' => 'Audit refund'], [], $aC, $aH), [200]);
$record('GET', '/api/referrals/me', hit('GET', '/api/referrals/me', [], [], $sC), [200]);
$record('GET', '/api/counselling-services', hit('GET', '/api/counselling-services'), [200]);
$record('GET', '/api/counselling-services/:param', hit('GET', "/api/counselling-services/{$svcId}"), [200]);
$rSvcInit = hit('POST', '/api/counselling-services/purchase/initiate', ['service_id' => $svcId], [], $sC, $sH);
$record('POST', '/api/counselling-services/purchase/initiate', $rSvcInit, [201]);
$svcPurOid = (string)($rSvcInit['body']['order_id'] ?? '');
$record('POST', '/api/counselling-services/purchase/verify', hit('POST', '/api/counselling-services/purchase/verify', ['order_id' => $svcPurOid, 'razorpay_order_id' => $svcPurOid, 'razorpay_payment_id' => 'pay_svc_aud'], [], $sC, $sH), [200]);
$record('GET', '/api/counselling-services/student/my-purchases', hit('GET', '/api/counselling-services/student/my-purchases', [], [], $sC), [200]);
$record('GET', '/api/counselling-services/admin/purchases', hit('GET', '/api/counselling-services/admin/purchases', [], [], $aC), [200]);
$svcPurId = (int)(Database::get('SELECT id FROM service_purchases WHERE order_id = ?', [$svcPurOid])['id'] ?? 1);
$record('PUT', '/api/counselling-services/admin/purchases/:param/assign', hit('PUT', "/api/counselling-services/admin/purchases/{$svcPurId}/assign", ['counsellor_id' => $cns['user']['id'], 'counsellor_name' => 'Audit Counsellor', 'counsellor_email' => $cns['user']['email']], [], $aC, $aH), [200]);
$record('PUT', '/api/counselling-services/admin/purchases/:param/status', hit('PUT', "/api/counselling-services/admin/purchases/{$svcPurId}/status", ['order_status' => 'In Progress'], [], $aC, $aH), [200]);

// --- MODULE 8: AdminController ---
$record('GET', '/api/admin/system-health', hit('GET', '/api/admin/system-health', [], [], $aC), [200]);
$record('GET', '/api/admin/analytics', hit('GET', '/api/admin/analytics', [], [], $aC), [200]);
$record('GET', '/api/admin/users', hit('GET', '/api/admin/users', [], [], $aC), [200]);
$record('POST', '/api/admin/users/:param/role', hit('POST', "/api/admin/users/{$stu['user']['id']}/role", ['role' => 'student'], [], $aC, $aH), [200]);
$record('POST', '/api/admin/users/:param/status', hit('POST', "/api/admin/users/{$stu['user']['id']}/status", ['status' => 'active'], [], $aC, $aH), [200]);
$record('GET', '/api/admin/seniors', hit('GET', '/api/admin/seniors', [], [], $aC), [200]);
$record('POST', '/api/admin/seniors/:param/verify', hit('POST', "/api/admin/seniors/{$seniorId}/verify", ['is_verified' => 1], [], $aC, $aH), [200]);
$record('POST', '/api/admin/mentors/:param/approve', hit('POST', "/api/admin/mentors/{$sen['user']['id']}/approve", [], [], $aC, $aH), [200]);
$record('POST', '/api/admin/mentors/:param/reject', hit('POST', "/api/admin/mentors/{$sen['user']['id']}/reject", ['reason' => 'Audit test'], [], $aC, $aH), [200]);
Database::run("UPDATE users SET approval_status = 'approved' WHERE id = ?", [$sen['user']['id']]);
$record('POST', '/api/admin/students/:param/assign-mentor', hit('POST', "/api/admin/students/{$stu['user']['id']}/assign-mentor", ['mentor_id' => $sen['user']['id']], [], $aC, $aH), [200]);
$record('GET', '/api/admin/payments', hit('GET', '/api/admin/payments', [], [], $aC), [200]);
$record('GET', '/api/admin/coupons', hit('GET', '/api/admin/coupons', [], [], $aC), [200]);
$record('POST', '/api/admin/coupons', hit('POST', '/api/admin/coupons', ['code' => 'ADM' . $sfx, 'discount_type' => 'flat', 'discount_value' => 50], [], $aC, $aH), [200, 201]);
$record('GET', '/api/admin/cms', hit('GET', '/api/admin/cms', [], [], $aC), [200]);
$rCms = hit('POST', '/api/admin/cms', ['title' => 'Audit CMS ' . $sfx, 'section' => 'banner', 'content' => 'Hello'], [], $aC, $aH);
$record('POST', '/api/admin/cms', $rCms, [200, 201]);
$cmsId = (int)($rCms['body']['id'] ?? (Database::get('SELECT id FROM cms_items ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('POST', '/api/admin/cms/:param/status', hit('POST', "/api/admin/cms/{$cmsId}/status", ['status' => 'published'], [], $aC, $aH), [200]);
$record('GET', '/api/admin/audit-logs', hit('GET', '/api/admin/audit-logs', [], [], $aC), [200]);
$record('GET', '/api/admin/login-logs', hit('GET', '/api/admin/login-logs', [], [], $aC), [200]);
$record('GET', '/api/admin/cutoffs', hit('GET', '/api/admin/cutoffs', [], [], $aC), [200]);
$record('GET', '/api/admin/cutoffs/stats', hit('GET', '/api/admin/cutoffs/stats', [], [], $aC), [200]);
$record('GET', '/api/admin/cutoffs/coverage', hit('GET', '/api/admin/cutoffs/coverage', [], [], $aC), [200]);
$rCut = hit('POST', '/api/admin/cutoffs', ['authority_code' => $authCode, 'exam_code' => 'JEE_MAIN', 'college_name' => 'Audit Inst', 'branch_name' => 'ECE', 'category' => 'OPEN', 'closing_rank' => 5000], [], $aC, $aH);
$record('POST', '/api/admin/cutoffs', $rCut, [200, 201]);
$cutId = (int)($rCut['body']['id'] ?? (Database::get('SELECT id FROM cutoff_records ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('PUT', '/api/admin/cutoffs/:param', hit('PUT', "/api/admin/cutoffs/{$cutId}", ['closing_rank' => 5100], [], $aC, $aH), [200]);
$record('POST', '/api/admin/cutoffs/upload', hit('POST', '/api/admin/cutoffs/upload', ['records' => [['authority_code' => $authCode, 'exam_code' => 'JEE_MAIN', 'college_name' => 'Bulk Inst', 'branch_name' => 'ME', 'category' => 'OPEN', 'closing_rank' => 8000]]], [], $aC, $aH), [200, 201]);
$record('POST', '/api/admin/cutoffs/deduplicate', hit('POST', '/api/admin/cutoffs/deduplicate', [], [], $aC, $aH), [200]);
$record('POST', '/api/admin/cutoffs/sync', hit('POST', '/api/admin/cutoffs/sync', [], [], $aC, $aH), [200]);
$record('DELETE', '/api/admin/cutoffs/:param', hit('DELETE', "/api/admin/cutoffs/{$cutId}", [], [], $aC, $aH), [200]);
$record('GET', '/api/integration/counselling/schedules', hit('GET', '/api/integration/counselling/schedules'), [200]);
$record('GET', '/api/integration/counselling/notices', hit('GET', '/api/integration/counselling/notices'), [200]);
$record('GET', '/api/integration/counselling/seat-matrices', hit('GET', '/api/integration/counselling/seat-matrices'), [200]);
$record('GET', '/api/integration/counselling/historical-cutoffs', hit('GET', '/api/integration/counselling/historical-cutoffs'), [200]);
$record('GET', '/api/integration/sources', hit('GET', '/api/integration/sources', [], [], $aC), [200]);
$rSrc = hit('POST', '/api/integration/sources', ['name' => 'Audit Source ' . $sfx, 'authority_code' => $authCode, 'base_url' => 'https://josaa.nic.in', 'category' => 'official_portal'], [], $aC, $aH);
$record('POST', '/api/integration/sources', $rSrc, [200, 201]);
$srcId = (int)($rSrc['body']['id'] ?? (Database::get('SELECT id FROM external_sources ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('PUT', '/api/integration/sources/:param', hit('PUT', "/api/integration/sources/{$srcId}", ['name' => 'Audit Source Upd'], [], $aC, $aH), [200]);
$record('POST', '/api/admin/sources/:param/verify-url', hit('POST', "/api/admin/sources/{$srcId}/verify-url", [], [], $aC, $aH), [200]);
$record('POST', '/api/integration/sync/:param', hit('POST', "/api/integration/sync/{$srcId}", [], [], $aC, $aH), [200]);
$record('GET', '/api/integration/sync-logs', hit('GET', '/api/integration/sync-logs', [], [], $aC), [200]);
$record('GET', '/api/integration/verification-queue', hit('GET', '/api/integration/verification-queue', [], [], $aC), [200]);
$vqRow = Database::get('SELECT id FROM data_verification_queue ORDER BY id DESC LIMIT 1');
if (!$vqRow) {
    Database::run("INSERT INTO data_verification_queue (entity_type, source_key, title, extracted_data, original_source_url, status) VALUES ('official_announcements', 'josaa', 'Test Notice', '{\"title\":\"Test\"}', 'https://josaa.nic.in', 'pending')");
    $vqRow = Database::get('SELECT id FROM data_verification_queue ORDER BY id DESC LIMIT 1');
}
$vqId = (int)$vqRow['id'];
$record('PUT', '/api/integration/verification-queue/:param', hit('PUT', "/api/integration/verification-queue/{$vqId}", ['notes' => 'Checked'], [], $aC, $aH), [200]);
$record('POST', '/api/integration/verification-queue/:param/approve', hit('POST', "/api/integration/verification-queue/{$vqId}/approve", [], [], $aC, $aH), [200]);
$record('POST', '/api/integration/verification-queue/:param/reject', hit('POST', "/api/integration/verification-queue/{$vqId}/reject", ['reason' => 'Audit'], [], $aC, $aH), [200]);
$record('DELETE', '/api/integration/sources/:param', hit('DELETE', "/api/integration/sources/{$srcId}", [], [], $aC, $aH), [200]);

// --- MODULE 9: SecondaryController ---
$record('GET', '/api/senior-videos/categories', hit('GET', '/api/senior-videos/categories'), [200]);
$record('GET', '/api/senior-videos/colleges', hit('GET', '/api/senior-videos/colleges'), [200]);
$record('GET', '/api/senior-videos/suggestions', hit('GET', '/api/senior-videos/suggestions', [], ['q' => 'IIT']), [200]);
$rVid = hit('POST', '/api/senior-videos/upload', ['title' => 'Audit Video ' . $sfx, 'college_name' => 'IIT Bombay', 'category' => 'Campus', 'video_url' => 'https://example.com/v.mp4'], [], $nC, $nH);
$record('POST', '/api/senior-videos/upload', $rVid, [200, 201]);
$vidId = (int)($rVid['body']['video']['id'] ?? $rVid['body']['id'] ?? (Database::get('SELECT id FROM senior_experience_videos ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/senior-videos/senior/my-uploads', hit('GET', '/api/senior-videos/senior/my-uploads', [], [], $nC), [200]);
$record('GET', '/api/admin/videos', hit('GET', '/api/admin/videos', [], [], $aC), [200]);
$record('POST', '/api/admin/videos/:param/approve', hit('POST', "/api/admin/videos/{$vidId}/approve", [], [], $aC, $aH), [200]);
$record('GET', '/api/senior-videos', hit('GET', '/api/senior-videos'), [200]);
$record('GET', '/api/senior-videos/:param', hit('GET', "/api/senior-videos/{$vidId}"), [200]);
$record('PUT', '/api/senior-videos/:param', hit('PUT', "/api/senior-videos/{$vidId}", ['title' => 'Audit Video Upd'], [], $nC, $nH), [200]);
$record('POST', '/api/senior-videos/:param/status', hit('POST', "/api/senior-videos/{$vidId}/status", ['status' => 'approved'], [], $aC, $aH), [200]);
$record('POST', '/api/admin/videos/:param/reject', hit('POST', "/api/admin/videos/{$vidId}/reject", ['reason' => 'Audit'], [], $aC, $aH), [200]);
$record('GET', '/api/senior-videos/stream/:param', hit('GET', '/api/senior-videos/stream/nonexistent.mp4'), [404]);
$record('GET', '/api/senior-videos/thumbnail/:param', hit('GET', '/api/senior-videos/thumbnail/nonexistent.jpg'), [404]);
$record('DELETE', '/api/senior-videos/:param', hit('DELETE', "/api/senior-videos/{$vidId}", [], [], $nC, $nH), [200]);
$rVid2 = hit('POST', '/api/senior-videos/upload', ['title' => 'Audit Video 2 ' . $sfx, 'college_name' => 'IITD', 'category' => 'Hostel', 'video_url' => 'https://example.com/v2.mp4'], [], $nC, $nH);
$vidId2 = (int)($rVid2['body']['video']['id'] ?? $rVid2['body']['id'] ?? (Database::get('SELECT id FROM senior_experience_videos ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('DELETE', '/api/admin/videos/:param', hit('DELETE', "/api/admin/videos/{$vidId2}", [], [], $aC, $aH), [200]);
$rDoc = hit('POST', '/api/documents/upload', ['docType' => 'marksheet', 'originalName' => 'audit.pdf', 'mimeType' => 'application/pdf', 'base64Data' => base64_encode('%PDF-1.4 audit')], [], $sC, $sH);
$record('POST', '/api/documents/upload', $rDoc, [200, 201]);
$record('GET', '/api/documents', hit('GET', '/api/documents', [], [], $sC), [200]);
$docId = (int)($rDoc['body']['document']['id'] ?? $rDoc['body']['id'] ?? (Database::get('SELECT id FROM documents ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/documents/:param/download', hit('GET', "/api/documents/{$docId}/download", [], [], $sC), [200]);
$record('DELETE', '/api/documents/:param', hit('DELETE', "/api/documents/{$docId}", [], [], $sC, $sH), [200]);
$record('GET', '/api/seniors', hit('GET', '/api/seniors'), [200]);
$record('GET', '/api/notifications', hit('GET', '/api/notifications', [], [], $sC), [200]);
$record('GET', '/api/search', hit('GET', '/api/search', [], ['q' => 'IIT']), [200]);

// --- MODULE 10: CounsellingController ---
$record('POST', '/api/seniors/register', hit('POST', '/api/seniors/register', ['name' => 'Audit Sen2', 'email' => "aud_sen2_{$sfx}@test.com", 'college_name' => 'IITM', 'branch' => 'EE']), [201]);
$record('GET', '/api/seniors/:param', hit('GET', "/api/seniors/{$seniorId}"), [200]);
$record('PUT', '/api/seniors/:param', hit('PUT', "/api/seniors/{$seniorId}", ['bio' => 'Updated bio'], [], $nC, $nH), [200]);
$record('POST', '/api/seniors/:param/availability', hit('POST', "/api/seniors/{$seniorId}/availability", ['available_date' => '2027-01-20', 'start_time' => '10:00', 'end_time' => '11:00'], [], $nC, $nH), [200, 201]);
$record('GET', '/api/seniors/:param/availability', hit('GET', "/api/seniors/{$seniorId}/availability"), [200]);
$rBk = hit('POST', '/api/bookings', ['senior_id' => $seniorId, 'student_name' => 'Audit Stu', 'student_email' => $stu['user']['email'], 'session_date' => '2027-01-15', 'session_time' => '16:00'], [], $sC, $sH);
$record('POST', '/api/bookings', $rBk, [201]);
$bkId = (int)($rBk['body']['booking']['id'] ?? $rBk['body']['id'] ?? (Database::get('SELECT id FROM senior_bookings ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/bookings/student', hit('GET', '/api/bookings/student', [], [], $sC), [200]);
$record('GET', '/api/bookings/senior/:param', hit('GET', "/api/bookings/senior/{$seniorId}", [], [], $nC), [200]);
$record('POST', '/api/bookings/:param/status', hit('POST', "/api/bookings/{$bkId}/status", ['status' => 'completed'], [], $nC, $nH), [200]);
$record('POST', '/api/bookings/:param/feedback', hit('POST', "/api/bookings/{$bkId}/feedback", ['rating' => 5, 'feedback' => 'Great'], [], $sC, $sH), [200]);
$record('GET', '/api/zoom/config', hit('GET', '/api/zoom/config'), [200]);
$record('GET', '/api/live-sessions', hit('GET', '/api/live-sessions'), [200]);
$lsRow = Database::get('SELECT id FROM live_sessions LIMIT 1');
if (!$lsRow) {
    Database::run("INSERT INTO live_sessions (college, senior_name, topic, session_date) VALUES ('IITB', 'Audit', 'Q&A', '2027-02-01')");
    $lsRow = Database::get('SELECT id FROM live_sessions LIMIT 1');
}
$record('POST', '/api/book-slot', hit('POST', '/api/book-slot', ['session_id' => $lsRow['id'], 'student_name' => 'Audit', 'student_email' => $stu['user']['email']], [], $sC, $sH), [200, 201]);
$rRev = hit('POST', '/api/mentor-reviews', ['senior_id' => $seniorId, 'session_id' => $bkId, 'rating' => 5, 'review_text' => 'Helpful mentor'], [], $sC, $sH);
$record('POST', '/api/mentor-reviews', $rRev, [200, 201]);
$revId = (int)($rRev['body']['review']['id'] ?? $rRev['body']['id'] ?? (Database::get('SELECT id FROM mentor_reviews ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/mentor-reviews/senior/:param', hit('GET', "/api/mentor-reviews/senior/{$seniorId}"), [200]);
$record('GET', '/api/mentor-reviews/check-eligibility/:param', hit('GET', "/api/mentor-reviews/check-eligibility/{$seniorId}", [], [], $sC), [200]);
$record('GET', '/api/mentor-reviews/discovery', hit('GET', '/api/mentor-reviews/discovery'), [200]);
$record('PUT', '/api/mentor-reviews/:param/moderate', hit('PUT', "/api/mentor-reviews/{$revId}/moderate", ['status' => 'approved'], [], $aC, $aH), [200]);
$rCf = hit('POST', '/api/choice-filling/cases', ['exam' => 'JEE_MAIN', 'rank' => 2500, 'home_state' => 'Delhi', 'category' => 'OPEN'], [], $sC, $sH);
$record('POST', '/api/choice-filling/cases', $rCf, [200, 201]);
$cfId = (int)($rCf['body']['case']['id'] ?? $rCf['body']['id'] ?? (Database::get('SELECT id FROM choice_filling_cases ORDER BY id DESC LIMIT 1')['id'] ?? 1));
Database::run('UPDATE choice_filling_cases SET assigned_counsellor_email = ? WHERE id = ?', [$cns['user']['email'], $cfId]);
$record('GET', '/api/choice-filling/student/my-cases', hit('GET', '/api/choice-filling/student/my-cases', [], [], $sC), [200]);
$record('GET', '/api/choice-filling/counsellor/assigned', hit('GET', '/api/choice-filling/counsellor/assigned', [], [], $cC), [200]);
$record('GET', '/api/choice-filling/cases/:param', hit('GET', "/api/choice-filling/cases/{$cfId}", [], [], $sC), [200]);
$record('POST', '/api/choice-filling/cases/:param/recommendations', hit('POST', "/api/choice-filling/cases/{$cfId}/recommendations", ['college_name' => 'IIT Delhi', 'branch_name' => 'EE', 'priority_order' => 1], [], $cC, $cH), [200, 201]);
$record('GET', '/api/choice-filling/cases/:param/export', hit('GET', "/api/choice-filling/cases/{$cfId}/export", [], [], $sC), [200]);
$record('POST', '/api/choice-filling/cases/:param/messages', hit('POST', "/api/choice-filling/cases/{$cfId}/messages", ['message' => 'Hello counsellor'], [], $sC, $sH), [200, 201]);
$rCfr = hit('POST', '/api/counselling/choice-filling', ['exam' => 'JEE_MAIN', 'rank' => 3000], [], $sC, $sH);
$record('POST', '/api/counselling/choice-filling', $rCfr, [200, 201]);
$cfrId = (int)($rCfr['body']['request']['id'] ?? $rCfr['body']['id'] ?? (Database::get('SELECT id FROM choice_filling_requests ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/counselling/choice-filling', hit('GET', '/api/counselling/choice-filling', [], [], $sC), [200]);
$record('GET', '/api/counselling/choice-filling/:param', hit('GET', "/api/counselling/choice-filling/{$cfrId}", [], [], $sC), [200]);
$record('POST', '/api/counselling/choice-filling/:param/message', hit('POST', "/api/counselling/choice-filling/{$cfrId}/message", ['message' => 'Update please'], [], $sC, $sH), [200, 201]);
$record('POST', '/api/counselling/choice-filling/:param/status', hit('POST', "/api/counselling/choice-filling/{$cfrId}/status", ['status' => 'In Review'], [], $aC, $aH), [200]);
$record('POST', '/api/counselling/feedback', hit('POST', '/api/counselling/feedback', ['rating' => 5, 'comments' => 'Great'], [], $sC, $sH), [200, 201]);
$rRep = hit('POST', '/api/counselling/reporting-assistance', ['college_name' => 'IIT Delhi', 'reporting_date' => '2027-07-01'], [], $sC, $sH);
$record('POST', '/api/counselling/reporting-assistance', $rRep, [200, 201]);
$repId = (int)($rRep['body']['request']['id'] ?? $rRep['body']['id'] ?? (Database::get('SELECT id FROM reporting_assistance_requests ORDER BY id DESC LIMIT 1')['id'] ?? 1));
$record('GET', '/api/counselling/reporting-assistance', hit('GET', '/api/counselling/reporting-assistance', [], [], $sC), [200]);
$record('POST', '/api/counselling/reporting-assistance/:param/assign', hit('POST', "/api/counselling/reporting-assistance/{$repId}/assign", ['counsellor_email' => $cns['user']['email']], [], $aC, $aH), [200]);
$record('GET', '/api/counselling/reporting-checklist/:param', hit('GET', "/api/counselling/reporting-checklist/{$authCode}"), [200]);
$record('GET', '/api/college-reviews', hit('GET', '/api/college-reviews'), [200]);
$record('GET', '/api/subscriptions/status', hit('GET', '/api/subscriptions/status', [], [], $sC), [200]);
$record('POST', '/api/subscriptions/unlock', hit('POST', '/api/subscriptions/unlock', ['plan' => 'senior_insider', 'order_id' => $ordId1], [], $sC, $sH), [200]);
$notifRow = Database::get('SELECT id FROM notifications WHERE user_email = ? LIMIT 1', [$stu['user']['email']]);
if (!$notifRow) {
    Database::run("INSERT INTO notifications (user_email, category, title, message) VALUES (?, 'system', 'Audit', 'Test')", [$stu['user']['email']]);
    $notifRow = Database::get('SELECT id FROM notifications WHERE user_email = ? LIMIT 1', [$stu['user']['email']]);
}
$record('POST', '/api/notifications/:param/read', hit('POST', "/api/notifications/{$notifRow['id']}/read", [], [], $sC, $sH), [200]);
$record('GET', '/api/notifications/preferences', hit('GET', '/api/notifications/preferences', [], [], $sC), [200]);
$record('PUT', '/api/notifications/preferences', hit('PUT', '/api/notifications/preferences', ['email_enabled' => true], [], $sC, $sH), [200]);

// --- SECURITY, RBAC, CSRF, 404/405 & NEGATIVE SCENARIO MATRIX ---
$secChecks = [
    ['Retired GET /api/auth/google/config -> 404', hit('GET', '/api/auth/google/config'), [404]],
    ['Retired POST /api/auth/google -> 404', hit('POST', '/api/auth/google', ['email' => 'x@y.com']), [404]],
    ['405 Method Not Allowed on DELETE /api/health', hit('DELETE', '/api/health'), [405]],
    ['401 Unauthenticated GET /api/auth/me', hit('GET', '/api/auth/me'), [401]],
    ['401 Unauthenticated GET /api/admin/users', hit('GET', '/api/admin/users'), [401]],
    ['401 Unauthenticated POST /api/payments/create-order', hit('POST', '/api/payments/create-order', ['item_type' => 'premium_videos']), [401]],
    ['403 Student calling GET /api/admin/users', hit('GET', '/api/admin/users', [], [], $sC), [403]],
    ['403 Student calling POST /api/admin/coupons', hit('POST', '/api/admin/coupons', ['code' => 'X'], [], $sC, $sH), [403]],
    ['403 Student calling POST /api/payments/:id/refund', hit('POST', "/api/payments/{$payDbId1}/refund", [], [], $sC, $sH), [403]],
    ['403 Missing CSRF on PUT /api/auth/profile', hit('PUT', '/api/auth/profile', ['name' => 'NoCsrf'], [], $sC, []), [403]],
    ['403 Invalid CSRF on POST /api/payments/create-order', hit('POST', '/api/payments/create-order', ['item_type' => 'premium_videos'], [], $sC, ['X-CSRF-Token' => 'wrong']), [403]],
    ['400 Missing webhook signature', hit('POST', '/api/payments/webhook', [], [], [], [], '{}'), [401]],
    ['401 Invalid cron secret', hit('POST', '/api/cron/sync-opportunities', [], [], [], ['X-Cron-Secret' => 'bad']), [401]],
];
$secPassed = 0;
foreach ($secChecks as [$label, $res, $allowed]) {
    if (!in_array($res['status'], $allowed, true) || !empty($res['extraOut'])) {
        throw new RuntimeException("Security check failed ({$label}): HTTP {$res['status']}");
    }
    $secPassed++;
}

// --- MARIADB WRITE-EFFECT & STATE INTEGRITY VERIFICATION ---
$dbChecks = [
    ['Profile & dream-college persisted', (Database::get('SELECT name, target_college FROM users WHERE id = ?', [$stu['user']['id']])['target_college'] ?? '') === 'IIT Delhi'],
    ['Deleted account status=deleted', (Database::get('SELECT status FROM users WHERE id = ?', [$delUser['user']['id']])['status'] ?? '') === 'deleted'],
    ['Saved college deleted cleanly', Database::get('SELECT id FROM saved_colleges WHERE id = ?', [$savedColId]) === null],
    ['AI conversation deleted cleanly', Database::get('SELECT id FROM chat_conversations WHERE id = ?', [$convId]) === null],
    ['Refunded payment status=refunded', (Database::get('SELECT status FROM payments WHERE id = ?', [$payDbId1])['status'] ?? '') === 'refunded'],
    ['Coupon used_count restored to 0 after full refund', (int)(Database::get('SELECT used_count FROM coupons WHERE code = ?', [$auditCpn])['used_count'] ?? -1) === 0],
    ['Cancelled order status=cancelled', (Database::get('SELECT status FROM payments WHERE order_id = ?', [$rOrdCan['body']['order']['order_id'] ?? ''])['status'] ?? '') === 'cancelled'],
    ['Admin cutoff deleted cleanly', Database::get('SELECT id FROM cutoff_records WHERE id = ?', [$cutId]) === null],
    ['External source deleted cleanly', Database::get('SELECT id FROM external_sources WHERE id = ?', [$srcId]) === null],
    ['Booking status updated to completed', (Database::get('SELECT status FROM senior_bookings WHERE id = ?', [$bkId])['status'] ?? '') === 'completed'],
];
$dbPassed = 0;
foreach ($dbChecks as [$label, $ok]) {
    if (!$ok) {
        throw new RuntimeException("DB state verification failed: {$label}");
    }
    $dbPassed++;
}

// Summary & compare against api_inventory.json
$invPath = 'C:/Users/Harsh Arya/.gemini/antigravity/brain/352c9f49-fa20-42bf-8266-653d230d48a6/scratch/api_inventory.json';
$inv = json_decode((string)file_get_contents($invPath), true);
$missingExec = [];
foreach ($inv['phpEndpoints'] as $ep) {
    $key = $ep['method'] . ' ' . $ep['route'];
    if (!isset($results[$key])) {
        $missingExec[] = $key;
    }
}

$passed = 0; $failed = 0;
$failures = [];
foreach ($results as $k => $r) {
    if ($r['status'] === 'PASS') {
        $passed++;
    } else {
        $failed++;
        $failures[] = $r;
    }
}

$outJson = 'C:/Users/Harsh Arya/.gemini/antigravity/brain/352c9f49-fa20-42bf-8266-653d230d48a6/scratch/api_full_audit_results.json';
file_put_contents($outJson, json_encode([
    'totalExecuted' => count($results),
    'passed' => $passed,
    'failed' => $failed,
    'missingFromAuditScript' => $missingExec,
    'failures' => $failures,
    'results' => array_values($results),
], JSON_PRETTY_PRINT));

echo "Executed: " . count($results) . " | Passed: {$passed} | Failed: {$failed} | Missing: " . count($missingExec) . " | SecurityChecks: {$secPassed}/" . count($secChecks) . " | DbChecks: {$dbPassed}/" . count($dbChecks) . "\n";
if ($missingExec) {
    echo "Missing: " . implode(', ', $missingExec) . "\n";
}
foreach ($failures as $f) {
    echo "  FAIL: {$f['method']} {$f['route']} -> HTTP {$f['httpStatus']} | {$f['error']}\n";
}
exit($failed > 0 || count($missingExec) > 0 ? 1 : 0);
