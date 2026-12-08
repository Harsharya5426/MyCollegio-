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
CREATE TABLE seniors (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, email TEXT UNIQUE, phone TEXT, college_name TEXT, branch TEXT, year_of_study TEXT, session_price INTEGER DEFAULT 99, is_verified INTEGER DEFAULT 1, status TEXT DEFAULT 'approved');
CREATE TABLE counselling_services (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, category TEXT, price INTEGER NOT NULL DEFAULT 500, is_active INTEGER DEFAULT 1);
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
CREATE TABLE payments (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT UNIQUE NOT NULL, idempotency_key TEXT UNIQUE, gateway TEXT DEFAULT 'mock', gateway_payment_id TEXT, student_email TEXT NOT NULL, item_type TEXT NOT NULL, item_ref_id TEXT, gross_amount INTEGER NOT NULL, discount_amount INTEGER DEFAULT 0, net_amount INTEGER NOT NULL, coupon_code TEXT, currency TEXT DEFAULT 'INR', status TEXT DEFAULT 'created', refund_id TEXT, refund_status TEXT DEFAULT 'none', refund_amount INTEGER DEFAULT 0, refund_reason TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, description TEXT, discount_type TEXT DEFAULT 'percent', discount_value INTEGER NOT NULL, min_order_amount INTEGER DEFAULT 0, max_discount INTEGER, usage_limit INTEGER DEFAULT 100, used_count INTEGER DEFAULT 0, per_user_limit INTEGER DEFAULT 1, valid_until DATE, is_active INTEGER DEFAULT 1);
CREATE TABLE coupon_reservations (id INTEGER PRIMARY KEY AUTOINCREMENT, coupon_id INTEGER NOT NULL, coupon_code TEXT NOT NULL, student_email TEXT NOT NULL, order_id TEXT UNIQUE NOT NULL, idempotency_key TEXT, status TEXT NOT NULL DEFAULT 'reserved', expires_at DATETIME NOT NULL, redeemed_at DATETIME, released_at DATETIME, release_reason TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE payment_reconciliations (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL, gateway_payment_id TEXT NOT NULL, student_email TEXT NOT NULL, coupon_code TEXT, reservation_id INTEGER, amount INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'INR', source TEXT NOT NULL, reason_code TEXT NOT NULL, reason_message TEXT NOT NULL, reconciliation_status TEXT NOT NULL DEFAULT 'pending_refund', refund_reference TEXT, resolved_by TEXT, resolved_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(order_id, gateway_payment_id));
CREATE TABLE service_purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT UNIQUE NOT NULL, service_id INTEGER NOT NULL, student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL, amount_paid INTEGER NOT NULL, payment_status TEXT NOT NULL DEFAULT 'Pending Payment', payment_gateway_ref TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER, actor_email TEXT, actor_role TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT, outcome TEXT DEFAULT 'success', metadata TEXT, ip_address TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
");

// Seed minimal test rows
$pdo->exec("INSERT INTO counselling_authorities (code, name, official_website) VALUES ('JoSAA', 'Joint Seat Allocation Authority', 'https://josaa.nic.in')");
$pdo->exec("INSERT INTO counselling_services (id, title, category, price, is_active) VALUES (1, 'JoSAA Pro Counselling', 'counselling', 500, 1)");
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
assertTrue(
    $rReg['status'] === 201
    && $rReg['body']['email_delivery']['status'] === 'mocked'
    && !empty($rReg['body']['otpChallenge']['maskedEmail'])
    && ($rReg['body']['otpChallenge']['resendCooldownSeconds'] ?? 0) === 60
    && !empty($rReg['body']['otpChallenge']['resendAvailableAt']),
    'Pending registration or otpChallenge contract failed'
);
$rResendEarly = callApi('POST', '/api/auth/resend-registration-otp', ['email' => 'aarav@test.com']);
assertTrue($rResendEarly['status'] === 429 && ($rResendEarly['body']['retryAfterSeconds'] ?? 0) > 0, 'Early resend must return 429 with retryAfterSeconds');
assertTrue(Database::get('SELECT id FROM users WHERE email = ?', ['aarav@test.com']) === null, 'User must NOT exist before OTP verification');
$pass('2. Student registration enforces T&C, isolates pending_registrations, and sends mock Email OTP');

// 3. OTP verification creates user + Enrollment ID, rejects expired OTP, login & legacy scrypt detection
$knownOtp = '654321';
Database::run('UPDATE pending_registrations SET otp_hash = ?, otp_expires_at = ? WHERE email = ?', [AuthMiddleware::hashToken($knownOtp), gmdate('Y-m-d H:i:s', time() - 60), 'aarav@test.com']);
$rExpiredOtp = callApi('POST', '/api/auth/verify-registration-otp', ['email' => 'aarav@test.com', 'otp' => $knownOtp]);
assertTrue($rExpiredOtp['status'] === 400, 'Expired OTP must be rejected');
Database::run('UPDATE pending_registrations SET otp_expires_at = ? WHERE email = ?', [gmdate('Y-m-d H:i:s', time() + 600), 'aarav@test.com']);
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

// Suite 17: Google auth routes must be completely removed (404)
assertTrue(callApi('POST', '/api/auth/google', ['email' => 'ghost@test.com'], [], [], [], '', '127.0.0.17')['status'] === 404, 'Removed POST /api/auth/google must return 404');
assertTrue(callApi('GET', '/api/auth/google/config', [], [], [], [], '', '127.0.0.17')['status'] === 404, 'Removed GET /api/auth/google/config must return 404');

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
$pass('17. Full Auth parity (verify-email, resend-verification, google-removed, demo-login, role-upgrade, rate-limit) verified');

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

// 19. Email + Password Only Authentication & Bcrypt/Scrypt Hash Compatibility Suite
$syn2y = password_hash('SynthPass@123', PASSWORD_BCRYPT, ['cost' => 12]);
$syn2a = '$2a$' . substr($syn2y, 4);
$syn2b = '$2b$' . substr($syn2y, 4);
$synScrypt = bin2hex(random_bytes(16)) . ':' . bin2hex(random_bytes(64));
assertTrue(PasswordService::verify('SynthPass@123', $syn2y)['valid'] === true, '$2y$ bcrypt must verify');
assertTrue(PasswordService::verify('SynthPass@123', $syn2a)['valid'] === true, '$2a$ bcrypt must verify');
assertTrue(PasswordService::verify('SynthPass@123', $syn2b)['valid'] === true, '$2b$ bcrypt must verify');
$scRes = PasswordService::verify('SynthPass@123', $synScrypt);
assertTrue($scRes['valid'] === false && $scRes['legacyScrypt'] === true, 'Node.js salt:128hex scrypt format must be flagged as legacyScrypt');
assertTrue(callApi('GET', '/api/auth/google/config', [], [], [], [], '', '127.0.0.19')['status'] === 404, 'GET /api/auth/google/config must return 404');
assertTrue(callApi('POST', '/api/auth/google', ['idToken' => 'fake-token'], [], [], [], '', '127.0.0.19')['status'] === 404, 'POST /api/auth/google must return 404');
assertTrue(callApi('POST', '/api/auth/login', ['email' => 'unver@test.com'], [], [], [], '', '127.0.0.19')['status'] === 400, 'Email-only login without password must fail');
assertTrue(callApi('POST', '/api/auth/login', ['email' => 'unver@test.com', 'password' => 'WrongPass@999'], [], [], [], '', '127.0.0.19')['status'] === 401, 'Wrong password login must fail with 401');
assertTrue(in_array(callApi('POST', '/api/auth/login', ['email' => 'missing-user@test.com', 'password' => 'Pass@1234'], [], [], [], '', '127.0.0.19')['status'], [401, 404], true), 'Unregistered email login must fail');
$rEmailPassOk = callApi('POST', '/api/auth/login', ['email' => 'unver@test.com', 'password' => 'Pass@1234'], [], [], [], '', '127.0.0.19');
assertTrue($rEmailPassOk['status'] === 200 && $rEmailPassOk['body']['user']['email'] === 'unver@test.com', 'Verified email+password login must succeed');
$pass('19. Email+password-only authentication and Google auth removal verified');

// 20. Coupon Atomic Redemption, Retry Idempotency, Expiry, Disabled, Exhausted & Unlimited Regression
$cSess = Database::get("SELECT id FROM user_sessions WHERE user_id = (SELECT id FROM users WHERE email = 'unver@test.com') ORDER BY id DESC LIMIT 1");
$cTok = bin2hex(random_bytes(16));
$cCsrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_jti = ?, csrf_token_hash = ? WHERE id = ?', [AuthMiddleware::hashToken($cTok), AuthMiddleware::hashToken($cCsrf), $cSess['id']]);

Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('ONEUSE', 'percent', 10, 1, 0, 5, 1)");
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, is_active) VALUES ('EXPIRED', 'percent', 10, 10, 0, 1)");
Database::run("UPDATE coupons SET valid_until = '2020-01-01' WHERE code = 'EXPIRED'");
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, is_active) VALUES ('DISABLED', 'percent', 10, 10, 0, 0)");
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('UNLIM', 'flat', 50, 0, 0, 0, 1)");

assertTrue(callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'EXPIRED'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 400, 'Expired coupon must be rejected');
assertTrue(callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'DISABLED'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 400, 'Disabled coupon must be rejected');

$o1 = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'ONEUSE'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$o2Blocked = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'ONEUSE'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
assertTrue($o1['status'] === 201 && $o2Blocked['status'] === 400, 'First order reserves ONEUSE; second concurrent order must be blocked at createOrder');

$v1 = callApi('POST', '/api/payments/verify', ['order_id' => $o1['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$v1Retry = callApi('POST', '/api/payments/verify', ['order_id' => $o1['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$whPayload1 = json_encode(['event' => 'payment.captured', 'payload' => ['payment' => ['entity' => ['id' => 'pay_wh_dup_1', 'order_id' => $o1['body']['order']['order_id']]]]]);
$whSig1 = hash_hmac('sha256', $whPayload1, $_ENV['PAYMENT_WEBHOOK_SECRET']);
$v1WebhookDup = callApi('POST', '/api/payments/webhook', [], [], [], ['X-Razorpay-Signature' => $whSig1], $whPayload1, '127.0.0.20');
assertTrue($v1['status'] === 200 && $v1Retry['status'] === 200 && ($v1Retry['body']['idempotent'] ?? false) === true, 'Duplicate verify retry must be idempotent');
assertTrue($v1WebhookDup['status'] === 200, 'Duplicate webhook after capture must be idempotent');
$cRow = Database::get("SELECT used_count FROM coupons WHERE code = 'ONEUSE'");
$rRow1 = Database::get('SELECT status FROM coupon_reservations WHERE order_id = ?', [$o1['body']['order']['order_id']]);
assertTrue((int)$cRow['used_count'] === 1 && ($rRow1['status'] ?? '') === 'redeemed', 'used_count must stay 1 and reservation redeemed');

// Unlimited coupon allows multiple captures
$u1 = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'UNLIM'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
$u2 = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'UNLIM'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20');
assertTrue(callApi('POST', '/api/payments/verify', ['order_id' => $u1['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 200, 'Unlimited coupon capture 1 failed');
assertTrue(callApi('POST', '/api/payments/verify', ['order_id' => $u2['body']['order']['order_id']], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.20')['status'] === 200, 'Unlimited coupon capture 2 failed');
$pass('20. Coupon atomic reservation, usage-limit, retry/webhook idempotency, expired/disabled & unlimited verified');

// 21. Coupon Reservation Expiry, Release, Late Payment Reconciliation, Refund & Rollback Safety
// 21a. Captured/redeemed reservation is NEVER released by expiry sweeper
Database::run('UPDATE coupon_reservations SET expires_at = ? WHERE order_id = ?', ['2020-01-01 00:00:00', $o1['body']['order']['order_id']]);
PaymentsController::expireStaleReservations();
$rRow1After = Database::get('SELECT status FROM coupon_reservations WHERE order_id = ?', [$o1['body']['order']['order_id']]);
assertTrue(($rRow1After['status'] ?? '') === 'redeemed', 'Already redeemed reservation must NEVER be expired/released');

// 21b. Reservation expiry releases slot for another user; late payment after expiry triggers reconciliation_required
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('EXPREL', 'percent', 10, 1, 0, 1, 1)");
$lateOrder = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'EXPREL'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.21');
assertTrue($lateOrder['status'] === 201, 'Initial reservation for EXPREL must succeed');
$lateOid = $lateOrder['body']['order']['order_id'];
Database::run('UPDATE coupon_reservations SET expires_at = ? WHERE order_id = ?', ['2020-01-01 00:00:00', $lateOid]);
PaymentsController::expireStaleReservations();
$lateResAfterExp = Database::get('SELECT status FROM coupon_reservations WHERE order_id = ?', [$lateOid]);
assertTrue(($lateResAfterExp['status'] ?? '') === 'expired', 'Unpaid expired reservation must transition to expired');

// Another user (buyer2@test.com) claims EXPREL before late payment arrives
Database::run("INSERT INTO users (name, email, password_hash, role, email_verified, status) VALUES ('BuyerTwo', 'buyer2@test.com', ?, 'student', 1, 'active')", [PasswordService::hash('Pass@1234')]);
$stuUser = Database::get("SELECT id FROM users WHERE email = 'buyer2@test.com'");
$s2Tok = bin2hex(random_bytes(16));
$s2Csrf = bin2hex(random_bytes(16));
Database::run(
    'INSERT INTO user_sessions (token_jti, user_id, revoked, expires_at, last_activity_at, csrf_token_hash) VALUES (?, ?, 0, ?, ?, ?)',
    [AuthMiddleware::hashToken($s2Tok), $stuUser['id'], gmdate('Y-m-d H:i:s', time() + 3600), gmdate('Y-m-d H:i:s'), AuthMiddleware::hashToken($s2Csrf)]
);
$winnerOrder = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'EXPREL'], [], ['mc_session' => $s2Tok, 'mc_csrf' => $s2Csrf], ['X-CSRF-Token' => $s2Csrf], '', '127.0.0.21');
assertTrue($winnerOrder['status'] === 201, 'Second user must be able to claim expired reservation slot');
$winnerOid = $winnerOrder['body']['order']['order_id'];
assertTrue(callApi('POST', '/api/payments/verify', ['order_id' => $winnerOid], [], ['mc_session' => $s2Tok, 'mc_csrf' => $s2Csrf], ['X-CSRF-Token' => $s2Csrf], '', '127.0.0.21')['status'] === 200, 'Second user payment capture must succeed');

// Now late payment arrives for $lateOid after capacity is exhausted -> verifyPayment & webhook must record reconciliation_required idempotently
$lateVerify = callApi('POST', '/api/payments/verify', ['order_id' => $lateOid, 'payment_id' => 'pay_late_1'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.21');
assertTrue($lateVerify['status'] === 409 && ($lateVerify['body']['code'] ?? '') === 'RECONCILIATION_REQUIRED', 'Late payment after exhaustion must return 409 RECONCILIATION_REQUIRED');
$lateWhPayload = json_encode(['event' => 'payment.captured', 'payload' => ['payment' => ['entity' => ['id' => 'pay_late_1', 'order_id' => $lateOid]]]]);
$lateWhSig = hash_hmac('sha256', $lateWhPayload, $_ENV['PAYMENT_WEBHOOK_SECRET']);
$lateWh = callApi('POST', '/api/payments/webhook', [], [], [], ['X-Razorpay-Signature' => $lateWhSig], $lateWhPayload, '127.0.0.21');
assertTrue($lateWh['status'] === 200 && ($lateWh['body']['reconciliation_required'] ?? false) === true, 'Duplicate late webhook must acknowledge idempotently with reconciliation_required');
$reconRows = Database::all('SELECT * FROM payment_reconciliations WHERE order_id = ?', [$lateOid]);
$expRelCoupon = Database::get("SELECT used_count FROM coupons WHERE code = 'EXPREL'");
assertTrue(count($reconRows) === 1 && $reconRows[0]['reconciliation_status'] === 'pending_refund' && (int)$expRelCoupon['used_count'] === 1, 'Exactly 1 reconciliation row and used_count=1 must exist');

// 21c. Failed payment & cancelOrder release reservation cleanly
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('RELTEST', 'percent', 10, 1, 0, 1, 1)");
$failOrder = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'RELTEST'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.21');
$failOid = $failOrder['body']['order']['order_id'];
$failWhPayload = json_encode(['event' => 'payment.failed', 'payload' => ['payment' => ['entity' => ['id' => 'pay_fail_1', 'order_id' => $failOid]]]]);
$failWhSig = hash_hmac('sha256', $failWhPayload, $_ENV['PAYMENT_WEBHOOK_SECRET']);
assertTrue(callApi('POST', '/api/payments/webhook', [], [], [], ['X-Razorpay-Signature' => $failWhSig], $failWhPayload, '127.0.0.21')['status'] === 200, 'Failed webhook must succeed');
$failRes = Database::get('SELECT status FROM coupon_reservations WHERE order_id = ?', [$failOid]);
assertTrue(($failRes['status'] ?? '') === 'released', 'Failed payment must release coupon reservation');

$cancelOrder = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 500, 'coupon_code' => 'RELTEST'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.21');
assertTrue($cancelOrder['status'] === 201, 'Retry after failed payment must succeed');
$cancelOid = $cancelOrder['body']['order']['order_id'];
assertTrue(callApi('POST', '/api/payments/cancel', ['order_id' => $cancelOid], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.21')['status'] === 200, 'User cancelOrder must succeed');
assertTrue((Database::get('SELECT status FROM coupon_reservations WHERE order_id = ?', [$cancelOid])['status'] ?? '') === 'released', 'Cancelled order must release coupon reservation');

// 21d. Refund handling, coupon restoration, reconciliation resolution & duplicate refund prevention
$winnerPayRow = Database::get('SELECT id FROM payments WHERE order_id = ?', [$winnerOid]);
$latePayRow = Database::get('SELECT id FROM payments WHERE order_id = ?', [$lateOid]);
$adminUser = Database::get("SELECT id FROM users WHERE email = 'admin@test.com'");
$aTok = bin2hex(random_bytes(16));
$aCsrf = bin2hex(random_bytes(16));
Database::run(
    'INSERT INTO user_sessions (token_jti, user_id, revoked, expires_at, last_activity_at, csrf_token_hash) VALUES (?, ?, 0, ?, ?, ?)',
    [AuthMiddleware::hashToken($aTok), $adminUser['id'], gmdate('Y-m-d H:i:s', time() + 3600), gmdate('Y-m-d H:i:s'), AuthMiddleware::hashToken($aCsrf)]
);
$rRef1 = callApi('POST', '/api/payments/' . $winnerPayRow['id'] . '/refund', ['reason' => 'Customer requested refund'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.21');
$rRefDup = callApi('POST', '/api/payments/' . $winnerPayRow['id'] . '/refund', ['reason' => 'Duplicate refund'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.21');
assertTrue($rRef1['status'] === 200 && $rRef1['body']['payment']['status'] === 'refunded', 'Admin refund of captured order must succeed');
assertTrue($rRefDup['status'] === 409, 'Duplicate refund must be rejected with 409');
assertTrue((int)(Database::get("SELECT used_count FROM coupons WHERE code = 'EXPREL'")['used_count'] ?? -1) === 0, 'Refund must decrement used_count safely to 0');

$rRefRecon = callApi('POST', '/api/payments/' . $latePayRow['id'] . '/refund', ['reason' => 'Reconciliation refund', 'refund_reference' => 'rfnd_late_1'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.21');
assertTrue($rRefRecon['status'] === 200 && (Database::get('SELECT reconciliation_status FROM payment_reconciliations WHERE order_id = ?', [$lateOid])['reconciliation_status'] ?? '') === 'refunded', 'Refunding reconciliation_required order must resolve reconciliation row');

// 21e. DB failure rollback leaves coupon counts & reservations untouched
$rollbackFailed = false;
try {
    Database::transaction(static function () use ($winnerOid): void {
        Database::run("UPDATE coupons SET used_count = used_count + 1 WHERE code = 'EXPREL'");
        throw new RuntimeException('Simulated DB failure');
    });
} catch (RuntimeException $e) {
    $rollbackFailed = true;
}
assertTrue($rollbackFailed && (int)(Database::get("SELECT used_count FROM coupons WHERE code = 'EXPREL'")['used_count'] ?? -1) === 0, 'Transaction rollback must preserve coupon count');

$pass('21. Coupon reservation expiry, failure/cancel release, late-payment reconciliation, refund & rollback safety verified');

// 22. Server-Side Authoritative Pricing, Validate Per-User Parity, Razorpay Refund API/Manual/Partial & Service Purchase Security
// 22a. Authoritative pricing prevents client underpayment & rejects unknown item_types
$tamperedOrder = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => 1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
assertTrue($tamperedOrder['status'] === 201 && (int)$tamperedOrder['body']['order']['gross_amount'] === 500, 'Client amount=1 must be overridden by authoritative server price 500');
assertTrue(callApi('POST', '/api/payments/create-order', ['item_type' => 'evil_custom', 'amount' => 100], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Unsupported item_type must be rejected');
assertTrue(callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '99999', 'amount' => 500], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Unknown counselling_service must be rejected');
assertTrue(callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'amount' => -50], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Negative amount must be rejected');
$premOrder = callApi('POST', '/api/payments/create-order', ['item_type' => 'premium_videos', 'item_ref_id' => 'senior-insider', 'amount' => 5], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
assertTrue($premOrder['status'] === 201 && (int)$premOrder['body']['order']['gross_amount'] === 499, 'premium_videos must enforce canonical server price 499');

// 22b. validateCoupon() per-user parity (rejects when authenticated user exhausted per_user_limit)
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('VALPERUSER', 'percent', 10, 10, 0, 1, 1)");
assertTrue(callApi('POST', '/api/coupons/validate', ['coupon_code' => 'VALPERUSER', 'amount' => 500], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 200, 'validateCoupon should allow before user uses coupon');
$vpuOrd = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'coupon_code' => 'VALPERUSER'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
assertTrue($vpuOrd['status'] === 201, 'createOrder with VALPERUSER must succeed');
assertTrue(callApi('POST', '/api/coupons/validate', ['coupon_code' => 'VALPERUSER', 'amount' => 500], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'validateCoupon must reject once user holds active reservation');

// 22c. Razorpay refund workflow (4xx fail, ambiguous -> reconciliation, pending -> webhook confirm, partial refund does NOT restore coupon, manual verify_refund_id)
$_ENV['PAYMENT_PROVIDER'] = 'razorpay';
$_ENV['PAYMENT_KEY_ID'] = 'rzp_test_key_id';
$_ENV['PAYMENT_KEY_SECRET'] = 'rzp_test_key_secret_123456';
$vpuOid = $vpuOrd['body']['order']['order_id'];
$vpuPayId = 'pay_rzp_test_1';
$vpuSig = hash_hmac('sha256', "{$vpuOid}|{$vpuPayId}", $_ENV['PAYMENT_KEY_SECRET']);
HttpClient::$mockHandler = static function (string $method, string $url) use ($vpuOid, $vpuPayId): array {
    if ($method === 'GET' && str_contains($url, '/v1/payments/' . $vpuPayId) && !str_contains($url, '/refunds/')) {
        return ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => $vpuPayId, 'order_id' => $vpuOid, 'status' => 'captured', 'amount' => 45000, 'currency' => 'INR']), 'error' => null];
    }
    return ['ok' => false, 'status' => 400, 'body' => json_encode(['error' => ['description' => 'Refund rejected by bank']]), 'error' => null];
};
$capRzp = callApi('POST', '/api/payments/verify', ['razorpay_order_id' => $vpuOid, 'razorpay_payment_id' => $vpuPayId, 'razorpay_signature' => $vpuSig], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
assertTrue($capRzp['status'] === 200, 'Razorpay verify with captured gateway payment must succeed');
$vpuDbId = (int)Database::get('SELECT id FROM payments WHERE order_id = ?', [$vpuOid])['id'];

// 4xx refund failure keeps payment captured and coupon used_count=1
$ref4xx = callApi('POST', "/api/payments/{$vpuDbId}/refund", ['reason' => 'Test 4xx'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.22');
assertTrue($ref4xx['status'] === 502 && (int)Database::get("SELECT used_count FROM coupons WHERE code = 'VALPERUSER'")['used_count'] === 1, '4xx gateway refund failure must not restore coupon or mark refunded');

// Timeout/5xx ambiguous refund -> refund_status=reconciliation_required
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 504, 'body' => '', 'error' => 'Gateway timeout'];
$ref504 = callApi('POST', "/api/payments/{$vpuDbId}/refund", ['reason' => 'Test timeout'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.22');
assertTrue($ref504['status'] === 502 && Database::get('SELECT refund_status FROM payments WHERE id = ?', [$vpuDbId])['refund_status'] === 'reconciliation_required', 'Gateway timeout must flag refund_status=reconciliation_required');

// Partial refund processed -> status=partially_refunded and coupon used_count REMAINS 1
HttpClient::$mockHandler = static fn(): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'rfnd_part_1', 'payment_id' => 'pay_rzp_test_1', 'amount' => 10000, 'status' => 'processed']), 'error' => null];
$refPartial = callApi('POST', "/api/payments/{$vpuDbId}/refund", ['refund_amount' => 100, 'reason' => 'Partial'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.22');
assertTrue($refPartial['status'] === 200 && $refPartial['body']['payment']['status'] === 'partially_refunded' && (int)Database::get("SELECT used_count FROM coupons WHERE code = 'VALPERUSER'")['used_count'] === 1, 'Partial refund must NOT restore coupon capacity');

// Pending remaining refund -> 202 pending, then refund.processed webhook completes full refund & restores coupon
HttpClient::$mockHandler = static fn(): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'rfnd_rem_2', 'payment_id' => 'pay_rzp_test_1', 'amount' => 35000, 'status' => 'pending']), 'error' => null];
$refPend = callApi('POST', "/api/payments/{$vpuDbId}/refund", ['refund_amount' => 350, 'reason' => 'Remaining'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.22');
assertTrue($refPend['status'] === 202 && (int)Database::get("SELECT used_count FROM coupons WHERE code = 'VALPERUSER'")['used_count'] === 1, 'Pending refund must not restore coupon until confirmed');
$rfndWhPayload = json_encode(['event' => 'refund.processed', 'payload' => ['refund' => ['entity' => ['id' => 'rfnd_rem_2', 'payment_id' => $vpuPayId, 'amount' => 35000]]]]);
$rfndWhSig = hash_hmac('sha256', $rfndWhPayload, $_ENV['PAYMENT_WEBHOOK_SECRET']);
assertTrue(callApi('POST', '/api/payments/webhook', [], [], [], ['X-Razorpay-Signature' => $rfndWhSig], $rfndWhPayload, '127.0.0.22')['status'] === 200, 'refund.processed webhook must succeed');
assertTrue(Database::get('SELECT status FROM payments WHERE id = ?', [$vpuDbId])['status'] === 'refunded' && (int)Database::get("SELECT used_count FROM coupons WHERE code = 'VALPERUSER'")['used_count'] === 0, 'Confirmed full refund via webhook must mark refunded and restore coupon');

// Manual Razorpay Dashboard refund verification (verify_refund_id)
Database::run("INSERT INTO coupons (code, discount_type, discount_value, usage_limit, used_count, per_user_limit, is_active) VALUES ('MANRFND', 'percent', 10, 5, 0, 5, 1)");
$mrOrd = callApi('POST', '/api/payments/create-order', ['item_type' => 'counselling_service', 'item_ref_id' => '1', 'coupon_code' => 'MANRFND'], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
$mrOid = $mrOrd['body']['order']['order_id'];
$mrPayId = 'pay_man_1';
$mrSig = hash_hmac('sha256', "{$mrOid}|{$mrPayId}", $_ENV['PAYMENT_KEY_SECRET']);
HttpClient::$mockHandler = static fn(string $m, string $u): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => $mrPayId, 'order_id' => $mrOid, 'status' => 'captured', 'amount' => 45000, 'currency' => 'INR']), 'error' => null];
assertTrue(callApi('POST', '/api/payments/verify', ['razorpay_order_id' => $mrOid, 'razorpay_payment_id' => $mrPayId, 'razorpay_signature' => $mrSig], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 200, 'Manual refund order capture must succeed');
$mrDbId = (int)Database::get('SELECT id FROM payments WHERE order_id = ?', [$mrOid])['id'];

// Fabricated verify_refund_id rejected by Razorpay -> 502, coupon remains used_count=1
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 404, 'body' => json_encode(['error' => ['description' => 'Refund not found']]), 'error' => null];
$mrBad = callApi('POST', "/api/payments/{$mrDbId}/refund", ['verify_refund_id' => 'rfnd_fake_999'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.22');
assertTrue($mrBad['status'] === 502 && (int)Database::get("SELECT used_count FROM coupons WHERE code = 'MANRFND'")['used_count'] === 1, 'Unverified manual refund ref must fail with 502 and preserve coupon used_count');

// Verified manual verify_refund_id -> 200, refund_id stored, coupon restored to 0
HttpClient::$mockHandler = static fn(string $m, string $u): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'rfnd_manual_real_1', 'payment_id' => $mrPayId, 'amount' => 45000, 'status' => 'processed']), 'error' => null];
$mrGood = callApi('POST', "/api/payments/{$mrDbId}/refund", ['verify_refund_id' => 'rfnd_manual_real_1', 'reason' => 'Manual dashboard refund verified'], [], ['mc_session' => $aTok, 'mc_csrf' => $aCsrf], ['X-CSRF-Token' => $aCsrf], '', '127.0.0.22');
assertTrue($mrGood['status'] === 200 && $mrGood['body']['payment']['refund_id'] === 'rfnd_manual_real_1' && (int)Database::get("SELECT used_count FROM coupons WHERE code = 'MANRFND'")['used_count'] === 0, 'Verified manual dashboard refund must complete refund and restore coupon');

// 22d. Service Purchase Verification Security (all edge cases)
$spOrd1 = 'svc_sec_1';
$spOrd2 = 'svc_sec_2';
Database::run("INSERT INTO service_purchases (order_id, service_id, student_name, student_email, student_phone, amount_paid, payment_status) VALUES (?, 1, 'Unver', 'unver@test.com', '9999999999', 500, 'Pending Payment')", [$spOrd1]);
Database::run("INSERT INTO payments (order_id, gateway, student_email, item_type, item_ref_id, gross_amount, net_amount, currency, status) VALUES (?, 'razorpay', 'unver@test.com', 'counselling_service', '1', 500, 500, 'INR', 'created')", [$spOrd1]);
Database::run("INSERT INTO service_purchases (order_id, service_id, student_name, student_email, student_phone, amount_paid, payment_status) VALUES (?, 1, 'Buyer2', 'buyer2@test.com', '8888888888', 500, 'Pending Payment')", [$spOrd2]);
Database::run("INSERT INTO payments (order_id, gateway, student_email, item_type, item_ref_id, gross_amount, net_amount, currency, status) VALUES (?, 'razorpay', 'buyer2@test.com', 'counselling_service', '1', 500, 500, 'INR', 'created')", [$spOrd2]);
$spPay1 = 'pay_svc_1';
$spSig1 = hash_hmac('sha256', "{$spOrd1}|{$spPay1}", $_ENV['PAYMENT_KEY_SECRET']);
$spSig2 = hash_hmac('sha256', "{$spOrd2}|{$spPay1}", $_ENV['PAYMENT_KEY_SECRET']);

// Another user's order -> 403
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd2, 'razorpay_order_id' => $spOrd2, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig2], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 403, 'Another user purchase must return 403');
// Different razorpay_order_id -> 400
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_order_id' => $spOrd2, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig2], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Order ID substitution must return 400');
// Valid signature from different purchase -> 400
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig2], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Signature from different order must return 400');
// Missing payment record -> 404
Database::run("INSERT INTO service_purchases (order_id, service_id, student_name, student_email, student_phone, amount_paid, payment_status) VALUES ('svc_nopay', 1, 'Unver', 'unver@test.com', '9999999999', 500, 'Pending Payment')");
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => 'svc_nopay', 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 404, 'Missing payments record must return 404');
// Authorized-only (not captured) -> 409
HttpClient::$mockHandler = static fn(): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'pay_svc_1', 'order_id' => 'svc_sec_1', 'status' => 'authorized', 'amount' => 50000, 'currency' => 'INR']), 'error' => null];
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_order_id' => $spOrd1, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 409, 'Authorized but uncaptured payment must return 409');
// Wrong amount -> 400
HttpClient::$mockHandler = static fn(): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'pay_svc_1', 'order_id' => 'svc_sec_1', 'status' => 'captured', 'amount' => 100, 'currency' => 'INR']), 'error' => null];
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_order_id' => $spOrd1, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Incorrect gateway amount must return 400');
// Wrong currency -> 400
HttpClient::$mockHandler = static fn(): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'pay_svc_1', 'order_id' => 'svc_sec_1', 'status' => 'captured', 'amount' => 50000, 'currency' => 'USD']), 'error' => null];
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_order_id' => $spOrd1, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22')['status'] === 400, 'Incorrect gateway currency must return 400');
// Valid captured payment -> 200, duplicate verification -> 200 idempotent
HttpClient::$mockHandler = static fn(): array => ['ok' => true, 'status' => 200, 'body' => json_encode(['id' => 'pay_svc_1', 'order_id' => 'svc_sec_1', 'status' => 'captured', 'amount' => 50000, 'currency' => 'INR']), 'error' => null];
$spOk = callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_order_id' => $spOrd1, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
$spDup = callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd1, 'razorpay_order_id' => $spOrd1, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig1], [], ['mc_session' => $cTok, 'mc_csrf' => $cCsrf], ['X-CSRF-Token' => $cCsrf], '', '127.0.0.22');
assertTrue($spOk['status'] === 200 && $spDup['status'] === 200 && ($spDup['body']['idempotent'] ?? false) === true, 'Valid service purchase verify and idempotent retry must succeed');
// Failed & refunded payments -> 409
Database::run("UPDATE payments SET status = 'failed' WHERE order_id = ?", [$spOrd2]);
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd2, 'razorpay_order_id' => $spOrd2, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig2], [], ['mc_session' => $s2Tok, 'mc_csrf' => $s2Csrf], ['X-CSRF-Token' => $s2Csrf], '', '127.0.0.22')['status'] === 409, 'Failed payment must return 409');
Database::run("UPDATE payments SET status = 'refunded' WHERE order_id = ?", [$spOrd2]);
assertTrue(callApi('POST', '/api/counselling-services/purchase/verify', ['order_id' => $spOrd2, 'razorpay_order_id' => $spOrd2, 'razorpay_payment_id' => $spPay1, 'razorpay_signature' => $spSig2], [], ['mc_session' => $s2Tok, 'mc_csrf' => $s2Csrf], ['X-CSRF-Token' => $s2Csrf], '', '127.0.0.22')['status'] === 409, 'Refunded payment must return 409');

HttpClient::resetForTests();
$_ENV['PAYMENT_PROVIDER'] = 'mock';
$pass('22. Authoritative pricing, validateCoupon parity, Razorpay refund lifecycle & service purchase security verified');

// 23. Brevo OTP Delivery, Error Classification, Resend Failure & Security Suite
$_ENV['EMAIL_PROVIDER'] = 'brevo';
$_ENV['BREVO_API_KEY'] = 'your_brevo_api_key_here';
$_ENV['EMAIL_FROM_ADDRESS'] = 'your_verified_sender_email@example.com';

$rBrevoCfg = callApi('POST', '/api/auth/register/student', ['name' => 'BrevoCfg', 'email' => 'brevo_cfg@test.com', 'mobile_number' => '9876543001', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevoCfg['status'] === 503 && ($rBrevoCfg['body']['code'] ?? '') === 'EMAIL_DELIVERY_FAILED' && ($rBrevoCfg['body']['email_delivery']['errorCategory'] ?? '') === 'config_error', 'Placeholder Brevo config must return 503 config_error');

$_ENV['BREVO_API_KEY'] = 'synthetic-brevo-mock-key-0000';
$_ENV['EMAIL_FROM_ADDRESS'] = 'noreply@mycollegio.example';

// 401 Auth failure
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 401, 'body' => json_encode(['code' => 'unauthorized', 'message' => 'Key not found']), 'error' => null];
$rBrevo401 = callApi('POST', '/api/auth/register/student', ['name' => 'Brevo401', 'email' => 'brevo_401@test.com', 'mobile_number' => '9876543002', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevo401['status'] === 502 && ($rBrevo401['body']['email_delivery']['errorCategory'] ?? '') === 'auth_error', 'Brevo 401 must return 502 auth_error');

// 400 Invalid sender
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 400, 'body' => json_encode(['code' => 'invalid_parameter', 'message' => 'Unverified sender email']), 'error' => null];
$rBrevoSender = callApi('POST', '/api/auth/register/student', ['name' => 'BrevoSnd', 'email' => 'brevo_snd@test.com', 'mobile_number' => '9876543003', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevoSender['status'] === 502 && ($rBrevoSender['body']['email_delivery']['errorCategory'] ?? '') === 'invalid_sender', 'Brevo invalid sender must return 502 invalid_sender');

// 400 Invalid recipient
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 400, 'body' => json_encode(['code' => 'invalid_parameter', 'message' => 'Invalid recipient address']), 'error' => null];
$rBrevoRec = callApi('POST', '/api/auth/register/student', ['name' => 'BrevoRec', 'email' => 'brevo_rec@test.com', 'mobile_number' => '9876543004', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevoRec['status'] === 502 && ($rBrevoRec['body']['email_delivery']['errorCategory'] ?? '') === 'invalid_recipient', 'Brevo invalid recipient must return 502 invalid_recipient');

// 429 Rate limit
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 429, 'body' => json_encode(['code' => 'too_many_requests', 'message' => 'Too many requests']), 'error' => null];
$rBrevo429 = callApi('POST', '/api/auth/register/student', ['name' => 'Brevo429', 'email' => 'brevo_429@test.com', 'mobile_number' => '9876543005', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevo429['status'] === 429 && ($rBrevo429['body']['email_delivery']['errorCategory'] ?? '') === 'rate_limited', 'Brevo 429 must return 429 rate_limited');

// Timeout
HttpClient::$mockHandler = static fn(): array => ['ok' => false, 'status' => 0, 'body' => '', 'error' => 'Operation timed out after 10000 milliseconds'];
$rBrevoTo = callApi('POST', '/api/auth/register/student', ['name' => 'BrevoTo', 'email' => 'brevo_to@test.com', 'mobile_number' => '9876543006', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevoTo['status'] === 502 && ($rBrevoTo['body']['email_delivery']['errorCategory'] ?? '') === 'timeout', 'Brevo timeout must return 502 timeout');

// DNS/TLS Exception
HttpClient::$mockHandler = static function (): array {
    throw new RuntimeException('SSL certificate problem: unable to get local issuer certificate');
};
$rBrevoTls = callApi('POST', '/api/auth/register/student', ['name' => 'BrevoTls', 'email' => 'brevo_tls@test.com', 'mobile_number' => '9876543007', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue($rBrevoTls['status'] === 502 && ($rBrevoTls['body']['email_delivery']['errorCategory'] ?? '') === 'network_or_tls', 'DNS/TLS exception must return 502 network_or_tls');

// Brevo 201 Success: accepted with messageId, subject must NOT leak raw OTP
$capturedBrevoPayload = null;
HttpClient::$mockHandler = static function (string $m, string $u, array $h, ?string $b) use (&$capturedBrevoPayload): array {
    $capturedBrevoPayload = json_decode((string)$b, true);
    return ['ok' => true, 'status' => 201, 'body' => json_encode(['messageId' => '<brevo-test-msg-1>']), 'error' => null];
};
$rBrevoOk = callApi('POST', '/api/auth/register/student', ['name' => 'BrevoOk', 'email' => 'brevo_ok@test.com', 'mobile_number' => '9876543008', 'password' => 'Pass@1234', 'accepted_terms' => true], [], [], [], '', '127.0.0.23');
assertTrue(
    $rBrevoOk['status'] === 201
    && ($rBrevoOk['body']['email_delivery']['status'] ?? '') === 'accepted'
    && ($rBrevoOk['body']['email_delivery']['messageId'] ?? '') === '<brevo-test-msg-1>'
    && is_array($capturedBrevoPayload)
    && !preg_match('/\d{6}/', (string)($capturedBrevoPayload['subject'] ?? ''))
    && !empty($capturedBrevoPayload['textContent'])
    && !empty($capturedBrevoPayload['htmlContent']),
    'Brevo 201 acceptance, payload structure, and non-OTP subject check failed'
);
$brevoRow = Database::get('SELECT email_delivery_status, brevo_message_id FROM pending_registrations WHERE email = ?', ['brevo_ok@test.com']);
assertTrue(($brevoRow['email_delivery_status'] ?? '') === 'accepted' && ($brevoRow['brevo_message_id'] ?? '') === '<brevo-test-msg-1>', 'pending_registrations must persist brevo_message_id');

HttpClient::resetForTests();
$_ENV['EMAIL_PROVIDER'] = 'mock';
$pass('23. Brevo OTP delivery, auth/sender/recipient/rate-limit/timeout/TLS failures & acceptance verified');

echo "\nCompleted: {$passed}/23 PHP 8.2 migration test suites passed.\n";
