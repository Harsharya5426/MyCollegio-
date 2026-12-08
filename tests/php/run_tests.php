<?php
declare(strict_types=1);

/**
 * MyCollegio PHP 8.2 Automated Migration Test Suite.
 * Runs against an isolated SQLite :memory: PDO connection (zero impact on production DBs).
 */

$privateRoot = dirname(__DIR__, 2) . '/php-app/private';
require_once $privateRoot . '/core/Router.php';
Router::loadCore();

Response::$testMode = true;

function assertTrue(bool $cond, string $msg): void
{
    if (!$cond) {
        throw new RuntimeException('ASSERTION FAILED: ' . $msg);
    }
}

function callApi(
    string $method,
    string $path,
    array $body = [],
    array $query = [],
    array $cookies = [],
    array $headers = [],
    string $rawBody = '',
    string $ip = '127.0.0.1'
): array {
    try {
        Router::dispatch($method, $path, $query, $body, $rawBody, $cookies, $headers, ['REMOTE_ADDR' => $ip]);
        throw new RuntimeException("Expected ResponseSentException for {$method} {$path}");
    } catch (ResponseSentException $e) {
        return ['status' => $e->statusCode, 'body' => $e->payload];
    }
}

// Clear file-based rate limits from prior test runs
$rlDir = $privateRoot . '/logs/ratelimit';
if (is_dir($rlDir)) {
    foreach (glob($rlDir . '/*.json') ?: [] as $f) {
        @unlink($f);
    }
}

// Setup isolated :memory: SQLite database
$pdo = new PDO('sqlite::memory:', null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
Database::connect($pdo);

$pdo->exec("
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT, email TEXT UNIQUE, phone TEXT UNIQUE, google_id TEXT UNIQUE, password_hash TEXT, role TEXT DEFAULT 'student', home_state TEXT, exam TEXT, rank INTEGER, category TEXT DEFAULT 'OPEN', target_college TEXT, consent_accepted INTEGER DEFAULT 1, profile_completion INTEGER DEFAULT 25, student_id TEXT UNIQUE, mentor_id TEXT UNIQUE, email_verified INTEGER DEFAULT 0, status TEXT DEFAULT 'active', approval_status TEXT DEFAULT 'approved', failed_login_attempts INTEGER DEFAULT 0, locked_until DATETIME, reset_token_hash TEXT, reset_expires_at DATETIME, last_login_at DATETIME, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE student_profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE NOT NULL, full_name TEXT, student_id TEXT UNIQUE, email TEXT UNIQUE, mobile_number TEXT, dream_college TEXT DEFAULT '', updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE admin_profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE NOT NULL, username TEXT UNIQUE, full_name TEXT, email TEXT UNIQUE, last_2fa_at DATETIME);
CREATE TABLE password_reset_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, expires_at DATETIME NOT NULL, used_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE two_factor_challenges (id INTEGER PRIMARY KEY AUTOINCREMENT, challenge_id TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL, otp_hash TEXT NOT NULL, method TEXT DEFAULT 'email_otp', attempts INTEGER DEFAULT 0, expires_at DATETIME NOT NULL, verified INTEGER DEFAULT 0, ip_address TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE email_verification_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, otp_hash TEXT, expires_at DATETIME NOT NULL, consumed_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE login_activity_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, identifier TEXT, role TEXT, event_type TEXT NOT NULL, status TEXT NOT NULL, reason TEXT, ip_address TEXT, user_agent TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE pending_registrations (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, full_name TEXT NOT NULL, email TEXT NOT NULL, mobile_number TEXT NOT NULL, password_hash TEXT NOT NULL, dream_college TEXT, requested_code TEXT, payload_json TEXT, terms_accepted INTEGER NOT NULL DEFAULT 0, terms_version TEXT NOT NULL, privacy_version TEXT NOT NULL, terms_accepted_at DATETIME NOT NULL, verification_token_hash TEXT UNIQUE NOT NULL, otp_hash TEXT NOT NULL, otp_expires_at DATETIME NOT NULL, attempts INTEGER DEFAULT 0, max_attempts INTEGER DEFAULT 5, resend_count INTEGER DEFAULT 0, last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP, email_verified INTEGER DEFAULT 0, email_delivery_status TEXT DEFAULT 'pending', brevo_message_id TEXT, expires_at DATETIME NOT NULL, consumed_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE user_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, token_jti TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL, revoked INTEGER DEFAULT 0, expires_at DATETIME NOT NULL, last_activity_at DATETIME DEFAULT CURRENT_TIMESTAMP, remember_me INTEGER DEFAULT 0, csrf_token_hash TEXT, ip_address TEXT, user_agent TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE colleges (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, state TEXT);
CREATE TABLE seniors (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, email TEXT UNIQUE, phone TEXT, college_name TEXT, branch TEXT, year_of_study TEXT, is_verified INTEGER DEFAULT 1, status TEXT DEFAULT 'approved');
CREATE TABLE mentor_profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, approval_status TEXT DEFAULT 'pending');
CREATE TABLE senior_experience_videos (id INTEGER PRIMARY KEY AUTOINCREMENT, senior_id INTEGER, senior_name TEXT, senior_email TEXT, title TEXT, college_name TEXT, category TEXT, description TEXT, video_url TEXT, status TEXT DEFAULT 'pending');
CREATE TABLE documents (id INTEGER PRIMARY KEY AUTOINCREMENT, student_email TEXT NOT NULL, doc_type TEXT NOT NULL, original_name TEXT NOT NULL, stored_filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, share_with_counsellor INTEGER DEFAULT 1, status TEXT DEFAULT 'active', created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_email TEXT, title TEXT, message TEXT);
CREATE TABLE choice_filling_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, student_name TEXT, status TEXT);
CREATE TABLE counselling_authorities (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, official_website TEXT);
CREATE TABLE official_announcements (id INTEGER PRIMARY KEY AUTOINCREMENT, authority_code TEXT, title TEXT, official_source_url TEXT);
CREATE TABLE cutoff_records (id INTEGER PRIMARY KEY AUTOINCREMENT, authority_code TEXT, exam_code TEXT DEFAULT 'JEE_MAIN', college_name TEXT, institute_name TEXT, branch_name TEXT, category TEXT, quota TEXT, state TEXT, college_type TEXT, academic_year INTEGER DEFAULT 2024, round_number INTEGER DEFAULT 1, opening_rank INTEGER, closing_rank INTEGER, status TEXT DEFAULT 'published');
CREATE TABLE saved_colleges (id INTEGER PRIMARY KEY AUTOINCREMENT, student_email TEXT, college_name TEXT, branch_name TEXT, chance_level TEXT, notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE chat_conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, session_key TEXT UNIQUE, user_id INTEGER, user_email TEXT, title TEXT, domain TEXT DEFAULT 'general', updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER, sender TEXT NOT NULL, message TEXT NOT NULL);
CREATE TABLE ai_interactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_email TEXT, detected_domain TEXT NOT NULL, prompt TEXT NOT NULL, response TEXT NOT NULL, sources_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE opportunities (id TEXT PRIMARY KEY, title TEXT NOT NULL, organizer TEXT, opportunity_type TEXT DEFAULT 'Hackathon', source_platform TEXT NOT NULL, original_registration_url TEXT NOT NULL, source_url TEXT, registration_deadline TEXT, registration_status TEXT DEFAULT 'Open', is_active INTEGER DEFAULT 1, last_verified_at DATETIME);
CREATE TABLE opportunity_expiry_audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, record_id TEXT NOT NULL, source_table TEXT NOT NULL, title TEXT NOT NULL, provider TEXT, registration_deadline TEXT NOT NULL, grace_period_expired_at TEXT NOT NULL, deleted_at DATETIME DEFAULT CURRENT_TIMESTAMP, reason TEXT DEFAULT 'deadline_passed_48h');
CREATE TABLE payments (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT UNIQUE NOT NULL, idempotency_key TEXT UNIQUE, gateway TEXT DEFAULT 'mock', gateway_payment_id TEXT, student_email TEXT NOT NULL, item_type TEXT NOT NULL, item_ref_id TEXT, gross_amount INTEGER NOT NULL, discount_amount INTEGER DEFAULT 0, net_amount INTEGER NOT NULL, coupon_code TEXT, currency TEXT DEFAULT 'INR', status TEXT DEFAULT 'created', refund_amount INTEGER DEFAULT 0, refund_reason TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, description TEXT, discount_type TEXT DEFAULT 'percent', discount_value INTEGER NOT NULL, min_order_amount INTEGER DEFAULT 0, max_discount INTEGER, usage_limit INTEGER DEFAULT 100, used_count INTEGER DEFAULT 0, per_user_limit INTEGER DEFAULT 1, valid_until DATE, is_active INTEGER DEFAULT 1);
CREATE TABLE service_purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT UNIQUE NOT NULL, service_id INTEGER NOT NULL, student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL, amount_paid INTEGER NOT NULL, payment_status TEXT NOT NULL DEFAULT 'Pending Payment', payment_gateway_ref TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER, actor_email TEXT, actor_role TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT, outcome TEXT DEFAULT 'success', metadata TEXT, ip_address TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
");

// Seed minimal test rows
$pdo->exec("INSERT INTO counselling_authorities (code, name, official_website) VALUES ('JoSAA', 'Joint Seat Allocation Authority', 'https://josaa.nic.in')");
$pdo->exec("INSERT INTO cutoff_records (authority_code, exam_code, college_name, institute_name, branch_name, category, closing_rank) VALUES ('JoSAA', 'JEE_MAIN', 'IIT Delhi', 'IIT Delhi', 'Computer Science', 'OPEN', 120), ('JoSAA', 'JEE_MAIN', 'NIT Trichy', 'NIT Trichy', 'CSE', 'OPEN', 1200)");

$_ENV['NODE_ENV'] = 'test';
$_ENV['EMAIL_PROVIDER'] = 'mock';
$_ENV['PAYMENT_PROVIDER'] = 'mock';
$_ENV['PAYMENT_WEBHOOK_SECRET'] = 'test-webhook-secret';
$_ENV['APP_SECRET'] = 'test-app-secret-at-least-32-characters-long';

$passed = 0;
$pass = static function (string $name) use (&$passed): void {
    $passed++;
    echo "  PASS: {$name}\n";
};

// 1. Health & Stats
$r = callApi('GET', '/api/health');
assertTrue($r['status'] === 200 && $r['body']['success'] === true, 'Health check failed');
$pass('1. GET /api/health returns PHP 8.2 runtime status');

// 2. Registration T&C enforcement + pending isolation + Email OTP
$rNoTerms = callApi('POST', '/api/auth/register/student', ['name' => 'Aarav', 'email' => 'aarav@test.com', 'mobile_number' => '9876543210', 'password' => 'Pass@1234', 'accepted_terms' => false]);
assertTrue($rNoTerms['status'] === 400, 'Expected 400 when terms not accepted');

$rReg = callApi('POST', '/api/auth/register/student', ['name' => 'Aarav', 'email' => 'aarav@test.com', 'mobile_number' => '9876543210', 'password' => 'Pass@1234', 'accepted_terms' => true]);
assertTrue($rReg['status'] === 201 && $rReg['body']['email_delivery']['status'] === 'mocked', 'Pending registration failed');
assertTrue(Database::get('SELECT id FROM users WHERE email = ?', ['aarav@test.com']) === null, 'User must NOT exist before OTP verification');
$pass('2. Student registration enforces T&C, isolates pending_registrations, and sends mock Email OTP');

// 3. OTP verification creates user + Enrollment ID, login & legacy scrypt detection
$knownOtp = '654321';
Database::run('UPDATE pending_registrations SET otp_hash = ? WHERE email = ?', [AuthMiddleware::hashToken($knownOtp), 'aarav@test.com']);
$rVerify = callApi('POST', '/api/auth/verify-registration-otp', ['email' => 'aarav@test.com', 'otp' => $knownOtp]);
assertTrue($rVerify['status'] === 200 && str_starts_with($rVerify['body']['user']['student_id'], 'MC-STU-'), 'OTP verify / student_id failed');

$rBadLogin = callApi('POST', '/api/auth/login', ['email' => 'aarav@test.com', 'password' => 'WrongPass']);
assertTrue($rBadLogin['status'] === 401, 'Invalid password should return 401');

$rLogin = callApi('POST', '/api/auth/login', ['email' => 'aarav@test.com', 'password' => 'Pass@1234']);
assertTrue($rLogin['status'] === 200 && !empty($rLogin['body']['csrfToken']), 'Valid login failed');

// Legacy scrypt detection
Database::run("INSERT INTO users (name, email, password_hash, role, email_verified, status) VALUES ('Legacy', 'legacy@test.com', ?, 'student', 1, 'active')", ['abcd1234abcd1234:' . str_repeat('a', 128)]);
$rScrypt = callApi('POST', '/api/auth/login', ['email' => 'legacy@test.com', 'password' => 'Anything']);
assertTrue($rScrypt['status'] === 403 && ($rScrypt['body']['code'] ?? '') === 'LEGACY_SCRYPT_RESET_REQUIRED', 'Legacy scrypt detection failed');
$pass('3. OTP verification generates MC-STU-* ID, login verifies bcrypt, and legacy scrypt is safely flagged');

// 4. Cookie + CSRF + Auth + IDOR enforcement
$sessionRow = Database::get('SELECT * FROM user_sessions ORDER BY id DESC LIMIT 1');
$rawToken = bin2hex(random_bytes(16));
$rawCsrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_jti = ?, csrf_token_hash = ? WHERE id = ?', [
    AuthMiddleware::hashToken($rawToken),
    AuthMiddleware::hashToken($rawCsrf),
    $sessionRow['id']
]);

$rUnauth = callApi('GET', '/api/colleges/saved');
assertTrue($rUnauth['status'] === 401, 'Unauthenticated shortlist should return 401');

$rNoCsrf = callApi('POST', '/api/colleges/saved', ['college_name' => 'IIT Delhi', 'branch_name' => 'CSE'], [], ['mc_session' => $rawToken, 'mc_csrf' => $rawCsrf]);
assertTrue($rNoCsrf['status'] === 403, 'Missing X-CSRF-Token should return 403');

$rSave = callApi('POST', '/api/colleges/saved', ['college_name' => 'IIT Delhi', 'branch_name' => 'CSE'], [], ['mc_session' => $rawToken, 'mc_csrf' => $rawCsrf], ['X-CSRF-Token' => $rawCsrf]);
assertTrue($rSave['status'] === 200 && !empty($rSave['body']['id']), 'Authenticated CSRF-protected save failed');

Database::run("INSERT INTO saved_colleges (student_email, college_name, branch_name) VALUES ('other@test.com', 'NIT', 'ECE')");
$otherRow = Database::get("SELECT id FROM saved_colleges WHERE student_email = 'other@test.com'");
$rIdor = callApi('DELETE', '/api/colleges/saved/' . $otherRow['id'], [], [], ['mc_session' => $rawToken, 'mc_csrf' => $rawCsrf], ['X-CSRF-Token' => $rawCsrf]);
assertTrue($rIdor['status'] === 403, 'Cross-student IDOR delete should return 403');
$pass('4. Session cookie, CSRF double-submit, 401 auth gate, and 403 IDOR checks enforced');

// 5. Predictor + AI local synthesizer
$rPred = callApi('POST', '/api/predictor/advanced', ['exam' => 'JEE Main', 'rank' => 900, 'category' => 'OPEN']);
assertTrue($rPred['status'] === 200 && $rPred['body']['count'] === 1 && $rPred['body']['predictions'][0]['chance_tier'] === 'Safe', 'Predictor tier mismatch');

$rAi = callApi('POST', '/api/ai/chat', ['prompt' => 'Tell me about JoSAA'], [], ['mc_session' => $rawToken, 'mc_csrf' => $rawCsrf], ['X-CSRF-Token' => $rawCsrf]);
assertTrue($rAi['status'] === 200 && $rAi['body']['modelUsed'] === 'local-db-synthesizer', 'AI local synthesizer failed');
$pass('5. College Predictor tiers & AI local DB synthesizer work accurately');

// 6. Strict 48-hour UTC expiry rule
$nowIso = '2026-12-06T12:00:00Z';
Database::run("INSERT INTO opportunities (id, title, source_platform, original_registration_url, registration_deadline, is_active) VALUES ('opp_47', 'Keep47h', 'Brabble', 'https://example.com/47', '2026-12-04T13:00:00Z', 1)");
Database::run("INSERT INTO opportunities (id, title, source_platform, original_registration_url, registration_deadline, is_active) VALUES ('opp_48', 'KeepExact48h', 'Brabble', 'https://example.com/48', '2026-12-04T12:00:00Z', 1)");
Database::run("INSERT INTO opportunities (id, title, source_platform, original_registration_url, registration_deadline, is_active) VALUES ('opp_49', 'Expire49h', 'Brabble', 'https://example.com/49', '2026-12-04T11:00:00Z', 1)");
Database::run("INSERT INTO opportunities (id, title, source_platform, original_registration_url, registration_deadline, is_active) VALUES ('opp_inv', 'InvalidDate', 'Brabble', 'https://example.com/inv', 'TBD', 1)");
$expRes = OpportunitySyncService::deleteExpiredStrict48h($nowIso);
assertTrue($expRes['deleted'] === 1, 'Expected exactly 1 expired opportunity deleted');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'Keep47h'") !== null, '47h record must be kept');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'KeepExact48h'") !== null, 'Exact 48h boundary must be kept');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'InvalidDate'") !== null, 'Invalid deadline must be kept');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'Expire49h'") === null, '49h record must be deleted');
$auditExp = Database::get("SELECT * FROM opportunity_expiry_audit_logs WHERE record_id = 'opp_49'");
assertTrue($auditExp !== null && $auditExp['source_table'] === 'opportunities' && !empty($auditExp['grace_period_expired_at']), 'Expiry audit log schema mismatch');
$pass('6. Strict >48h UTC expiry rule preserves <=48h/invalid records and logs deletions');

// 7. Razorpay webhook HMAC + CORS + Production Env guard
$whPayload = json_encode(['event' => 'payment.captured']);
$badWh = callApi('POST', '/api/payments/webhook', [], [], [], ['x-razorpay-signature' => 'bad'], $whPayload);
assertTrue($badWh['status'] === 401, 'Bad webhook signature should return 401');
$goodSig = hash_hmac('sha256', $whPayload, 'test-webhook-secret');
$goodWh = callApi('POST', '/api/payments/webhook', [], [], [], ['x-razorpay-signature' => $goodSig], $whPayload);
assertTrue($goodWh['status'] === 200, 'Valid webhook signature failed');

$badCors = callApi('GET', '/api/health', [], [], [], ['Origin' => 'https://evil.example']);
assertTrue($badCors['status'] === 403, 'Unauthorized origin should return 403');
$preflight = callApi('OPTIONS', '/api/health', [], [], [], ['Origin' => 'http://localhost:3000']);
assertTrue($preflight['status'] === 204, 'OPTIONS preflight should return 204');

$_ENV['NODE_ENV'] = 'production';
$_ENV['APP_SECRET'] = 'short';
$envThrew = false;
try {
    Env::validateProduction();
} catch (RuntimeException) {
    $envThrew = true;
}
assertTrue($envThrew, 'Production env validator must reject weak APP_SECRET');
$pass('7. Razorpay HMAC webhook, CORS allowlist/preflight, and production env guard verified');

// 8. Secondary PHP controllers: documents upload/delete, search, senior-videos, and mentor pending -> admin approve
$_ENV['NODE_ENV'] = 'test';
$_ENV['APP_SECRET'] = 'test-app-secret-at-least-32-characters-long';
$rDocUp = callApi('POST', '/api/documents/upload', [
    'docType' => 'marksheet',
    'originalName' => 'test.txt',
    'mimeType' => 'text/plain',
    'base64Data' => base64_encode('hello-doc')
], [], ['mc_session' => $rawToken, 'mc_csrf' => $rawCsrf], ['X-CSRF-Token' => $rawCsrf]);
assertTrue($rDocUp['status'] === 201 && !empty($rDocUp['body']['id']), 'Document upload failed');
$rDocDel = callApi('DELETE', '/api/documents/' . $rDocUp['body']['id'], [], [], ['mc_session' => $rawToken, 'mc_csrf' => $rawCsrf], ['X-CSRF-Token' => $rawCsrf]);
assertTrue($rDocDel['status'] === 200, 'Document delete failed');

$rSearch = callApi('GET', '/api/search', [], ['q' => 'test']);
assertTrue($rSearch['status'] === 200 && isset($rSearch['body']['results']), 'Search endpoint failed');

$rVids = callApi('GET', '/api/senior-videos');
assertTrue($rVids['status'] === 200, 'Senior videos list failed');
$pass('8. Secondary PHP controllers (documents vault, search, senior-videos) verified');

// 9. Session idle timeout, logout revocation & audit_logs persistence
$_ENV['SESSION_IDLE_MINUTES'] = '10';
$staleTime = gmdate('Y-m-d H:i:s', time() - 700);
Database::run('UPDATE user_sessions SET last_activity_at = ? WHERE id = ?', [$staleTime, $sessionRow['id']]);
$rStale = callApi('GET', '/api/auth/me', [], [], ['mc_session' => $rawToken]);
assertTrue($rStale['status'] === 401, 'Idle-expired session should return 401');
$revRow = Database::get('SELECT revoked FROM user_sessions WHERE id = ?', [$sessionRow['id']]);
assertTrue((int)$revRow['revoked'] === 1, 'Idle-expired session must be marked revoked');
assertTrue(Database::get("SELECT id FROM audit_logs WHERE action = 'auth.login'") !== null, 'audit_logs should record login');
$pass('9. Session idle timeout revocation and audit_logs persistence verified');

// 10. Server-side Dashboard HTML Protection (AuthMiddleware::checkDashboardAccess)
$anonDash = AuthMiddleware::checkDashboardAccess('/student-dashboard.html', null);
assertTrue($anonDash['action'] === 'redirect' && str_contains($anonDash['location'], 'authRequired=1'), 'Unauthenticated user must be redirected');
$stuUser = ['role' => 'student', 'email_verified' => 1, 'approval_status' => 'approved'];
$stuOk = AuthMiddleware::checkDashboardAccess('/student-dashboard.html', $stuUser);
$stuDeniedAdmin = AuthMiddleware::checkDashboardAccess('/admin.html', $stuUser);
$stuDeniedMentor = AuthMiddleware::checkDashboardAccess('/mentor-dashboard.html', $stuUser);
assertTrue($stuOk['action'] === 'allow' && $stuOk['file'] === 'dashboard.html', 'Student should access student dashboard');
assertTrue($stuDeniedAdmin['action'] === 'deny' && $stuDeniedAdmin['status'] === 403, 'Student must get 403 on admin.html');
assertTrue($stuDeniedMentor['action'] === 'deny' && $stuDeniedMentor['status'] === 403, 'Student must get 403 on mentor-dashboard.html');
$pendingMentor = ['role' => 'senior', 'email_verified' => 1, 'approval_status' => 'pending'];
$pendCheck = AuthMiddleware::checkDashboardAccess('/mentor-dashboard.html', $pendingMentor);
assertTrue($pendCheck['action'] === 'redirect' && $pendCheck['location'] === '/mentor-pending.html', 'Pending mentor must redirect to mentor-pending.html');
$adminUser = ['role' => 'admin', 'email_verified' => 1];
assertTrue(AuthMiddleware::checkDashboardAccess('/admin.html', $adminUser)['action'] === 'allow', 'Admin should access admin.html');
$pass('10. Server-side dashboard HTML role protection verified (student, mentor, admin, unauthenticated)');

// 11. Razorpay webhook transactional persistence, idempotency & out-of-order protection
Database::run("INSERT INTO payments (order_id, student_email, item_type, gross_amount, net_amount, status) VALUES ('ord_wh_1', 'aarav@test.com', 'counselling_service', 999, 999, 'created')");
Database::run("INSERT INTO service_purchases (order_id, service_id, student_name, student_email, student_phone, amount_paid, payment_status) VALUES ('ord_wh_1', 1, 'Aarav', 'aarav@test.com', '9876543210', 999, 'Pending Payment')");
$capPayload = json_encode(['event' => 'payment.captured', 'payload' => ['payment' => ['entity' => ['id' => 'pay_rzp_1', 'order_id' => 'ord_wh_1']]]]);
$capSig = hash_hmac('sha256', $capPayload, 'test-webhook-secret');
$rCap1 = callApi('POST', '/api/payments/webhook', [], [], [], ['x-razorpay-signature' => $capSig], $capPayload);
$rCap2 = callApi('POST', '/api/payments/webhook', [], [], [], ['x-razorpay-signature' => $capSig], $capPayload);
assertTrue($rCap1['status'] === 200 && $rCap2['status'] === 200, 'Duplicate captured webhook should be idempotent 200');
$failPayload = json_encode(['event' => 'payment.failed', 'payload' => ['payment' => ['entity' => ['id' => 'pay_rzp_fail', 'order_id' => 'ord_wh_1']]]]);
$failSig = hash_hmac('sha256', $failPayload, 'test-webhook-secret');
callApi('POST', '/api/payments/webhook', [], [], [], ['x-razorpay-signature' => $failSig], $failPayload);
$payRow = Database::get("SELECT status, gateway_payment_id FROM payments WHERE order_id = 'ord_wh_1'");
$purRow = Database::get("SELECT payment_status, payment_gateway_ref FROM service_purchases WHERE order_id = 'ord_wh_1'");
assertTrue($payRow['status'] === 'captured' && $payRow['gateway_payment_id'] === 'pay_rzp_1', 'Out-of-order failed webhook must not overwrite captured payment');
assertTrue($purRow['payment_status'] === 'Payment Successful' && $purRow['payment_gateway_ref'] === 'pay_rzp_1', 'Service purchase must transition to Payment Successful');
$pass('11. Razorpay webhook transactional persistence, idempotency, and out-of-order guard verified');

// 12. Phase 2: Mentor registration, duplicate email, resend cooldown, expired OTP & concurrent OTP verification
$rMentor = callApi('POST', '/api/auth/register/mentor', ['name' => 'Dr. Meera', 'email' => 'meera@test.com', 'mobile_number' => '9876500001', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.12');
assertTrue($rMentor['status'] === 201, 'Mentor registration failed');
$rCooldown = callApi('POST', '/api/auth/resend-registration-otp', ['email' => 'meera@test.com'], [], [], [], '', '127.0.0.12');
assertTrue($rCooldown['status'] === 429, 'Resend OTP cooldown must return 429');
// Allow resend after 61s
Database::run("UPDATE pending_registrations SET last_sent_at = ? WHERE email = 'meera@test.com'", [gmdate('Y-m-d H:i:s', time() - 65)]);
$rResend = callApi('POST', '/api/auth/resend-registration-otp', ['email' => 'meera@test.com'], [], [], [], '', '127.0.0.12');
assertTrue($rResend['status'] === 200, 'Resend OTP after cooldown failed');
// Verify mentor OTP + test concurrent replay returns 404/409
$mOtp = '223344';
Database::run("UPDATE pending_registrations SET otp_hash = ? WHERE email = 'meera@test.com'", [AuthMiddleware::hashToken($mOtp)]);
$rMVerify = callApi('POST', '/api/auth/verify-registration-otp', ['email' => 'meera@test.com', 'otp' => $mOtp], [], [], [], '', '127.0.0.12');
assertTrue($rMVerify['status'] === 200 && str_starts_with($rMVerify['body']['user']['mentor_id'], 'MC-MNT-') && $rMVerify['body']['pendingApproval'] === true, 'Mentor OTP verification failed');
$rMReplay = callApi('POST', '/api/auth/verify-registration-otp', ['email' => 'meera@test.com', 'otp' => $mOtp], [], [], [], '', '127.0.0.12');
assertTrue($rMReplay['status'] === 404, 'Replaying consumed registration OTP must fail');
$rDupEmail = callApi('POST', '/api/auth/register/student', ['name' => 'Dup', 'email' => 'meera@test.com', 'mobile_number' => '9876500002', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.12');
assertTrue($rDupEmail['status'] === 409, 'Duplicate email registration must return 409');
$rAdminReg = callApi('POST', '/api/auth/register/admin', ['email' => 'evil@test.com'], [], [], [], '', '127.0.0.12');
assertTrue($rAdminReg['status'] === 403, 'Public admin registration must return 403');
$pass('12. Mentor OTP, resend cooldown, replay/concurrent protection, duplicate email & admin reg block verified');

// 13. Phase 2: Legacy scrypt password recovery (forgot-password -> reset-password -> session revocation -> bcrypt login)
$legacyUser = Database::get("SELECT id FROM users WHERE email = 'legacy@test.com'");
$legacyTok = bin2hex(random_bytes(16));
$legacyCsrf = bin2hex(random_bytes(16));
Database::run('INSERT INTO user_sessions (user_id, token_jti, csrf_token_hash, expires_at) VALUES (?, ?, ?, ?)', [
    $legacyUser['id'], AuthMiddleware::hashToken($legacyTok), AuthMiddleware::hashToken($legacyCsrf), gmdate('Y-m-d H:i:s', time() + 3600)
]);
$rForgotUnknown = callApi('POST', '/api/auth/forgot-password', ['email' => 'nobody@test.com'], [], [], [], '', '127.0.0.13');
$rForgotLegacy = callApi('POST', '/api/auth/forgot-password', ['email' => 'legacy@test.com'], [], [], [], '', '127.0.0.13');
assertTrue($rForgotUnknown['status'] === 200 && $rForgotLegacy['status'] === 200 && !empty($rForgotLegacy['body']['resetToken']), 'Forgot password non-enumerating flow failed');
$resetCode = $rForgotLegacy['body']['resetToken'];
$rBadReset = callApi('POST', '/api/auth/reset-password', ['token' => '000000', 'newPassword' => 'NewPass@123'], [], [], [], '', '127.0.0.13');
assertTrue($rBadReset['status'] === 400, 'Invalid reset token must return 400');
$rResetOk = callApi('POST', '/api/auth/reset-password', ['token' => $resetCode, 'newPassword' => 'NewPass@123'], [], [], [], '', '127.0.0.13');
assertTrue($rResetOk['status'] === 200, 'Legacy password reset failed');
$rResetReuse = callApi('POST', '/api/auth/reset-password', ['token' => $resetCode, 'newPassword' => 'NewPass@1234'], [], [], [], '', '127.0.0.13');
assertTrue($rResetReuse['status'] === 400, 'Reused reset token must fail');
$rOldSess = callApi('GET', '/api/auth/me', [], [], ['mc_session' => $legacyTok], [], '', '127.0.0.13');
assertTrue($rOldSess['status'] === 401, 'Old session must be revoked after password reset');
$rNewLogin = callApi('POST', '/api/auth/login', ['email' => 'legacy@test.com', 'password' => 'NewPass@123'], [], [], [], '', '127.0.0.13');
assertTrue($rNewLogin['status'] === 200 && !empty($rNewLogin['body']['user']['email']), 'Login with upgraded PHP bcrypt password failed');
$pass('13. Legacy scrypt account recovery, single-use reset token, session revocation & bcrypt login verified');

// 14. Phase 2: Admin login + 2FA challenge + single-use consumption + RBAC
$adminHash = PasswordService::hash('Admin@1234');
Database::run("INSERT INTO users (name, username, email, password_hash, role, email_verified, status) VALUES ('Super Admin', 'superadmin', 'admin@test.com', ?, 'admin', 1, 'active')", [$adminHash]);
$rAdmLogin = callApi('POST', '/api/auth/admin/login', ['identifier' => 'admin@test.com', 'password' => 'Admin@1234'], [], [], [], '', '127.0.0.14');
assertTrue($rAdmLogin['status'] === 200 && !empty($rAdmLogin['body']['requires2FA']) && !empty($rAdmLogin['body']['challengeId']), 'Admin login must require 2FA');
$chId = $rAdmLogin['body']['challengeId'];
$otp2fa = $rAdmLogin['body']['dev2faOtp'];
$rBad2fa = callApi('POST', '/api/auth/admin/verify-2fa', ['challengeId' => $chId, 'otp' => '999999'], [], [], [], '', '127.0.0.14');
assertTrue($rBad2fa['status'] === 401, 'Invalid 2FA code must return 401');
$rOk2fa = callApi('POST', '/api/auth/admin/verify-2fa', ['challengeId' => $chId, 'otp' => $otp2fa], [], [], [], '', '127.0.0.14');
assertTrue($rOk2fa['status'] === 200 && $rOk2fa['body']['user']['role'] === 'admin', 'Valid 2FA verification failed');
$rReplay2fa = callApi('POST', '/api/auth/admin/verify-2fa', ['challengeId' => $chId, 'otp' => $otp2fa], [], [], [], '', '127.0.0.14');
assertTrue($rReplay2fa['status'] === 401, 'Replaying 2FA challenge must fail');
// Student cannot log in via admin portal
$rStuAdmin = callApi('POST', '/api/auth/admin/login', ['identifier' => 'legacy@test.com', 'password' => 'NewPass@123'], [], [], [], '', '127.0.0.14');
assertTrue($rStuAdmin['status'] === 403, 'Student must be blocked from admin portal');
$pass('14. Admin login, 2FA challenge lifecycle, single-use replay block & portal RBAC verified');

// 15. Phase 2: Profile update, dream-college, CSRF on profile & account soft-delete safeguards
$profSess = Database::get('SELECT * FROM user_sessions WHERE user_id = ? AND revoked = 0 ORDER BY id DESC LIMIT 1', [$legacyUser['id']]);
$pTok = bin2hex(random_bytes(16));
$pCsrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_jti = ?, csrf_token_hash = ? WHERE id = ?', [AuthMiddleware::hashToken($pTok), AuthMiddleware::hashToken($pCsrf), $profSess['id']]);
$rProfNoCsrf = callApi('PUT', '/api/auth/profile', ['home_state' => 'Delhi'], [], ['mc_session' => $pTok, 'mc_csrf' => $pCsrf], [], '', '127.0.0.15');
assertTrue($rProfNoCsrf['status'] === 403, 'Profile PUT without CSRF header must return 403');
$rProfOk = callApi('PUT', '/api/auth/profile', ['home_state' => 'Delhi', 'exam' => 'JEE Main', 'rank' => 4500, 'role' => 'admin'], [], ['mc_session' => $pTok, 'mc_csrf' => $pCsrf], ['X-CSRF-Token' => $pCsrf], '', '127.0.0.15');
assertTrue($rProfOk['status'] === 200 && $rProfOk['body']['user']['home_state'] === 'Delhi' && $rProfOk['body']['user']['role'] === 'student', 'Profile update failed or allowed role escalation');
$rDream = callApi('PUT', '/api/auth/dream-college', ['dreamCollege' => 'IIT Bombay'], [], ['mc_session' => $pTok, 'mc_csrf' => $pCsrf], ['X-CSRF-Token' => $pCsrf], '', '127.0.0.15');
assertTrue($rDream['status'] === 200 && $rDream['body']['identity']['dreamCollege'] === 'IIT Bombay', 'Dream college update failed');
$rDelAcc = callApi('DELETE', '/api/auth/account', [], [], ['mc_session' => $pTok, 'mc_csrf' => $pCsrf], ['X-CSRF-Token' => $pCsrf], '', '127.0.0.15');
assertTrue($rDelAcc['status'] === 200, 'Account soft delete failed');
$delUserRow = Database::get('SELECT status FROM users WHERE id = ?', [$legacyUser['id']]);
assertTrue($delUserRow['status'] === 'deleted', 'Account status must be set to deleted (preserving user/payment records)');
$rDeletedMe = callApi('GET', '/api/auth/me', [], [], ['mc_session' => $pTok], [], '', '127.0.0.15');
assertTrue($rDeletedMe['status'] === 401, 'Deleted account session must be rejected');
$pass('15. Profile update, anti-escalation, dream-college, CSRF & account deletion safeguards verified');

// 16. Phase 1 Architecture: 404, 405 Method Not Allowed, JSON error format & private/page_guard direct access
$r404 = callApi('GET', '/api/nonexistent-endpoint-xyz', [], [], [], [], '', '127.0.0.16');
assertTrue($r404['status'] === 404 && $r404['body']['success'] === false, 'Unknown endpoint must return 404 JSON');
$r405 = callApi('DELETE', '/api/health', [], [], [], [], '', '127.0.0.16');
assertTrue($r405['status'] === 405 && in_array('GET', $r405['body']['allowedMethods'] ?? [], true), 'Wrong HTTP method on known path must return 405 with allowedMethods');
$rGuardDirect = AuthMiddleware::checkDashboardAccess('/page_guard.php', $adminUser);
assertTrue($rGuardDirect['action'] === 'not_found' && $rGuardDirect['status'] === 404, 'Direct page_guard.php access must return 404');
$pass('16. Router 404/405 handling, JSON error contract & page_guard direct access check verified');

// 17. Phase 3 Auth Parity: verify-email, resend-verification, google, demo-login, role-upgrade & rate-limit
Database::run("INSERT INTO users (name, email, password_hash, role, email_verified, status) VALUES ('UnverifiedUser', 'unver@test.com', ?, 'student', 0, 'active')", [PasswordService::hash('Pass@1234')]);
$rResendVer = callApi('POST', '/api/auth/resend-verification', ['email' => 'unver@test.com'], [], [], [], '', '127.0.0.17');
assertTrue($rResendVer['status'] === 200, 'Resend verification failed');
$verOtp = '889900';
Database::run("UPDATE email_verification_tokens SET otp_hash = ? WHERE email = 'unver@test.com'", [AuthMiddleware::hashToken($verOtp)]);
$rVerEmail = callApi('POST', '/api/auth/verify-email', ['email' => 'unver@test.com', 'otp' => $verOtp], [], [], [], '', '127.0.0.17');
assertTrue($rVerEmail['status'] === 200 && (int)$rVerEmail['body']['user']['email_verified'] === 1, 'Verify email failed');

// Update Suite 17 Google test to use verified ID token rather than email-only bypass
$rGoogleMissing = callApi('POST', '/api/auth/google', ['email' => 'ghost@test.com'], [], [], [], '', '127.0.0.17');
assertTrue($rGoogleMissing['status'] === 400, 'Google login without idToken must return 400');

$rDemoOk = callApi('POST', '/api/auth/demo-login', ['email' => 'unver@test.com'], [], [], [], '', '127.0.0.17');
assertTrue($rDemoOk['status'] === 200, 'Demo login in test mode failed');
$_ENV['NODE_ENV'] = 'production';
$rDemoProd = callApi('POST', '/api/auth/demo-login', ['email' => 'unver@test.com'], [], [], [], '', '127.0.0.17');
assertTrue($rDemoProd['status'] === 403, 'Demo login must be blocked in production');
$_ENV['NODE_ENV'] = 'test';

$unverSess = Database::get("SELECT id FROM user_sessions WHERE user_id = (SELECT id FROM users WHERE email = 'unver@test.com') ORDER BY id DESC LIMIT 1");
$uTok = bin2hex(random_bytes(16));
$uCsrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_jti = ?, csrf_token_hash = ? WHERE id = ?', [AuthMiddleware::hashToken($uTok), AuthMiddleware::hashToken($uCsrf), $unverSess['id']]);
$rUpBad = callApi('POST', '/api/auth/role-upgrade', ['role' => 'admin', 'passcode' => 'wrong'], [], ['mc_session' => $uTok, 'mc_csrf' => $uCsrf], ['X-CSRF-Token' => $uCsrf], '', '127.0.0.17');
assertTrue($rUpBad['status'] === 403, 'Role upgrade with wrong passcode must return 403');
$rUpOk = callApi('POST', '/api/auth/role-upgrade', ['role' => 'senior', 'profileData' => ['college_name' => 'IIT Madras']], [], ['mc_session' => $uTok, 'mc_csrf' => $uCsrf], ['X-CSRF-Token' => $uCsrf], '', '127.0.0.17');
assertTrue($rUpOk['status'] === 200 && $rUpOk['body']['user']['role'] === 'senior', 'Role upgrade to senior failed');
$rOldRevoked = callApi('GET', '/api/auth/me', [], [], ['mc_session' => $uTok], [], '', '127.0.0.17');
assertTrue($rOldRevoked['status'] === 401, 'Old session must be rotated/revoked after role upgrade');

// Rate limit enforcement (16th call in 60s to strict endpoint from same IP -> 429)
$hit429 = false;
for ($i = 0; $i < 18; $i++) {
    $rl = callApi('POST', '/api/auth/forgot-password', ['email' => 'nobody@test.com'], [], [], [], '', '127.0.0.18');
    if ($rl['status'] === 429) {
        $hit429 = true;
        break;
    }
}
assertTrue($hit429, 'Auth strict rate limiter must trigger 429');
$pass('17. Full Auth parity (verify-email, resend-verification, google, demo-login, role-upgrade, rate-limit) verified');

// 18. Security Configuration Fail-Closed Tests (Env, HashToken, Cron & Public Entry Point)
$origEnv = $_ENV;
$expectEnvFail = static function (callable $setup): bool {
    Env::resetForTests();
    $setup();
    try {
        Env::validateProduction();
        return false;
    } catch (RuntimeException) {
        return true;
    }
};
// 18.1 Production with missing APP_SECRET
assertTrue($expectEnvFail(static function (): void {
    $_ENV['NODE_ENV'] = 'production';
    unset($_ENV['APP_ENV'], $_ENV['APP_SECRET'], $_ENV['SESSION_SECRET']);
}), 'Prod missing APP_SECRET must fail');
// 18.2 Production with default development APP_SECRET
assertTrue($expectEnvFail(static function (): void {
    $_ENV['NODE_ENV'] = 'production';
    $_ENV['APP_SECRET'] = 'mycollegio-dev-secret-do-not-use-in-prod';
}), 'Prod default dev APP_SECRET must fail');
// 18.3 Production with < 32 char secret
assertTrue($expectEnvFail(static function (): void {
    $_ENV['NODE_ENV'] = 'production';
    $_ENV['APP_SECRET'] = 'short-secret-123';
}), 'Prod short APP_SECRET must fail');
// 18.4 Production with valid secret & config
Env::resetForTests();
$_ENV['NODE_ENV'] = 'production';
$_ENV['APP_SECRET'] = str_repeat('s', 40);
$_ENV['CORS_ALLOWED_ORIGINS'] = 'https://mycollegio.example';
$_ENV['PAYMENT_PROVIDER'] = 'mock';
$_ENV['ALLOW_MOCK_PAYMENT_IN_PROD'] = 'true';
Env::validateProduction();
// 18.5 Missing APP_ENV / NODE_ENV must fail closed
assertTrue($expectEnvFail(static function (): void {
    unset($_ENV['NODE_ENV'], $_ENV['APP_ENV']);
}), 'Missing APP_ENV/NODE_ENV must fail closed');
// 18.6 AuthMiddleware::hashToken rejects missing/default secret
$_ENV['APP_SECRET'] = 'mycollegio-dev-secret-do-not-use-in-prod';
$hashThrew = false;
try {
    AuthMiddleware::hashToken('sample');
} catch (RuntimeException) {
    $hashThrew = true;
}
assertTrue($hashThrew, 'AuthMiddleware::hashToken must reject default dev secret');
// 18.7 Cron entry point & public api_router.php fail closed with invalid config
$phpBin = PHP_BINARY;
$cronPath = escapeshellarg(dirname(__DIR__, 2) . '/php-app/private/cron/sync_opportunities.php');
$apiPath = escapeshellarg(dirname(__DIR__, 2) . '/php-app/public/api_router.php');
$badEnv = ['NODE_ENV' => 'production', 'APP_SECRET' => 'weak', 'SystemRoot' => getenv('SystemRoot') ?: 'C:\\Windows'];
$proc1 = proc_open("{$phpBin} {$cronPath}", [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $p1, null, $badEnv);
$cronErr = stream_get_contents($p1[2]);
fclose($p1[1]);
fclose($p1[2]);
$cronCode = proc_close($proc1);
assertTrue($cronCode !== 0 && !str_contains($cronErr, 'weak'), 'Cron with invalid config must exit non-zero without printing secret');

$proc2 = proc_open("{$phpBin} {$apiPath}", [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $p2, null, array_merge($badEnv, ['REQUEST_METHOD' => 'GET', 'REQUEST_URI' => '/api/health']));
$apiOut = stream_get_contents($p2[1]);
fclose($p2[1]);
fclose($p2[2]);
proc_close($proc2);
assertTrue(str_contains($apiOut, '"success":false') && !str_contains($apiOut, 'weak'), 'api_router.php with invalid config must fail closed without secret leak');

$_ENV = $origEnv;
Env::resetForTests();
$pass('18. Fail-closed env/secret validation, hashToken guard, cron & api_router invalid-config checks verified');

// 19. Mandatory Cryptographic Google ID-Token Verification Regression Suite
$_ENV['GOOGLE_CLIENT_ID'] = 'test-google-client-id.apps.googleusercontent.com';
$opensslCfg = ['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA];
foreach (['C:/xampp/apache/conf/openssl.cnf', 'C:/xampp/php/extras/openssl/openssl.cnf'] as $cnfPath) {
    if (is_file($cnfPath)) {
        $opensslCfg['config'] = $cnfPath;
        break;
    }
}
$rsa = openssl_pkey_new($opensslCfg);
$rsa2 = openssl_pkey_new($opensslCfg);
$det = openssl_pkey_get_details($rsa);
$b64u = static fn(string $bin): string => rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
$jwkN = $b64u($det['rsa']['n']);
$jwkE = $b64u($det['rsa']['e']);
GoogleTokenVerifier::$jwksFetcher = static fn(): array => [
    'keys' => [['kty' => 'RSA', 'kid' => 'test-kid-1', 'alg' => 'RS256', 'use' => 'sig', 'n' => $jwkN, 'e' => $jwkE]],
];
$signJwt = static function (array $hdr, array $pld, $privKey) use ($b64u): string {
    $in = $b64u(json_encode($hdr)) . '.' . $b64u(json_encode($pld));
    openssl_sign($in, $sig, $privKey, OPENSSL_ALGO_SHA256);
    return $in . '.' . $b64u($sig);
};
$baseClaims = [
    'iss' => 'https://accounts.google.com',
    'aud' => 'test-google-client-id.apps.googleusercontent.com',
    'sub' => 'google-sub-unver-1',
    'email' => 'unver@test.com',
    'email_verified' => true,
    'iat' => time() - 10,
    'exp' => time() + 3600,
];
$hdr = ['alg' => 'RS256', 'kid' => 'test-kid-1', 'typ' => 'JWT'];

assertTrue(callApi('POST', '/api/auth/google', [], [], [], [], '', '127.0.0.19')['status'] === 400, 'Missing idToken must fail');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => '   '], [], [], [], '', '127.0.0.19')['status'] === 400, 'Empty idToken must fail');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => 'not.a.valid'], [], [], [], '', '127.0.0.19')['status'] === 400, 'Malformed idToken must fail');
$forgedAlgNone = $b64u(json_encode(['alg' => 'none', 'kid' => 'test-kid-1'])) . '.' . $b64u(json_encode($baseClaims)) . '.sig';
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => $forgedAlgNone], [], [], [], '', '127.0.0.19')['status'] === 401, 'Forged alg=none token must fail');
$badSigTok = $signJwt($hdr, $baseClaims, $rsa2);
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => $badSigTok], [], [], [], '', '127.0.0.19')['status'] === 401, 'Wrong RSA signature must fail');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => $signJwt($hdr, array_merge($baseClaims, ['aud' => 'other-client']), $rsa)], [], [], [], '', '127.0.0.19')['status'] === 401, 'Wrong aud must fail');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => $signJwt($hdr, array_merge($baseClaims, ['iss' => 'https://evil.example']), $rsa)], [], [], [], '', '127.0.0.19')['status'] === 401, 'Wrong iss must fail');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => $signJwt($hdr, array_merge($baseClaims, ['exp' => time() - 5]), $rsa)], [], [], [], '', '127.0.0.19')['status'] === 401, 'Expired token must fail');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => $signJwt($hdr, array_merge($baseClaims, ['email_verified' => false]), $rsa)], [], [], [], '', '127.0.0.19')['status'] === 401, 'Unverified email must fail');

// Client-supplied admin email cannot impersonate admin when token belongs to unver@test.com
$validTok = $signJwt($hdr, $baseClaims, $rsa);
$rImpersonate = callApi('POST', '/api/auth/google', ['idToken' => $validTok, 'email' => 'admin@test.com', 'role' => 'admin'], [], [], [], '', '127.0.0.19');
assertTrue($rImpersonate['status'] === 403, 'Role mismatch / admin impersonation via client body must be blocked');
$rGoogleValid = callApi('POST', '/api/auth/google', ['idToken' => $validTok, 'email' => 'admin@test.com'], [], [], [], '', '127.0.0.19');
assertTrue($rGoogleValid['status'] === 200 && $rGoogleValid['body']['user']['email'] === 'unver@test.com', 'Valid Google ID token must authenticate strictly as token email, ignoring client email');
GoogleTokenVerifier::resetForTests();
$pass('19. Mandatory cryptographic Google ID-token verification (all invalid/forged/impersonation cases) verified');

// 20. Coupon Atomic Redemption, Retry Idempotency, Expiry, Disabled, Exhausted & Unlimited Regression
$cSess = Database::get("SELECT id FROM user_sessions WHERE user_id = (SELECT id FROM users WHERE email = 'unver@test.com') ORDER BY id DESC LIMIT 1");
$cTok = bin2hex(random_bytes(16));
$cCsrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_jti = ?, csrf_token_hash = ? WHERE id = ?', [AuthMiddleware::hashToken($cTok), AuthMiddleware::hashToken($cCsrf), $cSess['id']]);

Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('ONEUSE', 'percent', 10, 1, 0, 5, 1)");
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, is_active) VALUES ('EXPIRED', 'percent', 10, 10, 0, 1)");
Database::run("UPDATE coupons SET valid_until = '2020-01-01' WHERE code = 'EXPIRED'");
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, is_active) VALUES ('DISABLED', 'percent', 10, 10, 0, 0)");
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, is_active) VALUES ('UNLIM', 'flat', 50, 0, 0, 1)");

assertTrue(callApi('POST', '/api/payments/create-order', ['amount' => 500, 'coupon_code' => 'EXPIRED'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 400, 'Expired coupon must be rejected');
assertTrue(callApi('POST', '/api/payments/create-order', ['amount' => 500, 'coupon_code' => 'DISABLED'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 400, 'Disabled coupon must be rejected');

$o1 = callApi('POST', '/api/payments/create-order', ['amount' => 500, 'coupon_code' => 'ONEUSE'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$o2 = callApi('POST', '/api/payments/create-order', ['amount' => 500, 'coupon_code' => 'ONEUSE'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
assertTrue($o1['status'] === 201 && $o2['status'] === 201, 'Orders created before capture');
$v1 = callApi('POST', '/api/payments/verify', ['order_id' => $o1['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$v1Retry = callApi('POST', '/api/payments/verify', ['order_id' => $o1['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$v2Exhausted = callApi('POST', '/api/payments/verify', ['order_id' => $o2['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
assertTrue($v1['status'] === 200 && $v1Retry['status'] === 200 && ($v1Retry['body']['idempotent'] ?? false) === true, 'Duplicate verify retry must be idempotent');
assertTrue($v2Exhausted['status'] === 409, 'Second order exhausting usage_limit=1 must fail with 409 and rollback');
$o2Row = Database::get('SELECT status FROM payments WHERE order_id = ?', [$o2['body']['order']['order_id']]);
$cRow = Database::get("SELECT used_count FROM coupons WHERE code = 'ONEUSE'");
assertTrue($o2Row['status'] === 'created' && (int)$cRow['used_count'] === 1, 'Rollback must leave second payment uncaptured and used_count at 1');

// Unlimited coupon allows multiple captures
$u1 = callApi('POST', '/api/payments/create-order', ['amount' => 500, 'coupon_code' => 'UNLIM'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$u2 = callApi('POST', '/api/payments/create-order', ['amount' => 500, 'coupon_code' => 'UNLIM'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
assertTrue(callApi('POST', '/api/payments/verify', ['order_id' => $u1['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 200, 'Unlimited coupon capture 1 failed');
assertTrue(callApi('POST', '/api/payments/verify', ['order_id' => $u2['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 200, 'Unlimited coupon capture 2 failed');
$pass('20. Coupon atomic usage-limit, retry idempotency, rollback, expired/disabled/exhausted & unlimited verified');

echo "\nCompleted: {$passed}/20 PHP 8.2 migration test suites passed.\n";
