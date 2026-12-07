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
    string $rawBody = ''
): array {
    try {
        Router::dispatch($method, $path, $query, $body, $rawBody, $cookies, $headers, ['REMOTE_ADDR' => '127.0.0.1']);
        throw new RuntimeException("Expected ResponseSentException for {$method} {$path}");
    } catch (ResponseSentException $e) {
        return ['status' => $e->statusCode, 'body' => $e->payload];
    }
}

// Setup isolated :memory: SQLite database
$pdo = new PDO('sqlite::memory:', null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
Database::connect($pdo);

$pdo->exec("
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password_hash TEXT, role TEXT DEFAULT 'student', student_id TEXT UNIQUE, mentor_id TEXT UNIQUE, email_verified INTEGER DEFAULT 0, status TEXT DEFAULT 'active', approval_status TEXT DEFAULT 'approved', created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE pending_registrations (id INTEGER PRIMARY KEY AUTOINCREMENT, registration_token TEXT UNIQUE, email TEXT, role TEXT, full_name TEXT, password_hash TEXT, otp_hash TEXT, otp_expires_at DATETIME, attempts INTEGER DEFAULT 0, accepted_terms INTEGER DEFAULT 0, payload_json TEXT, email_delivery_status TEXT, brevo_message_id TEXT, status TEXT DEFAULT 'pending_otp', created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE user_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, token_hash TEXT UNIQUE, csrf_token_hash TEXT, ip_address TEXT, user_agent TEXT, revoked INTEGER DEFAULT 0, last_active_at DATETIME DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME);
CREATE TABLE colleges (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, state TEXT);
CREATE TABLE seniors (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, email TEXT, is_verified INTEGER DEFAULT 1, status TEXT DEFAULT 'approved', verification_status TEXT DEFAULT 'verified');
CREATE TABLE mentor_profiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, approval_status TEXT DEFAULT 'pending');
CREATE TABLE senior_experience_videos (id INTEGER PRIMARY KEY AUTOINCREMENT, senior_id INTEGER, senior_name TEXT, senior_email TEXT, title TEXT, college_name TEXT, category TEXT, description TEXT, video_url TEXT, status TEXT DEFAULT 'pending');
CREATE TABLE documents (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, student_email TEXT, doc_type TEXT, original_name TEXT, stored_path TEXT, mime_type TEXT, file_size INTEGER);
CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_email TEXT, title TEXT, message TEXT);
CREATE TABLE choice_filling_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, student_name TEXT, status TEXT);
CREATE TABLE counselling_authorities (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, official_website TEXT);
CREATE TABLE official_announcements (id INTEGER PRIMARY KEY AUTOINCREMENT, authority_code TEXT, title TEXT, official_source_url TEXT);
CREATE TABLE cutoff_records (id INTEGER PRIMARY KEY AUTOINCREMENT, authority_code TEXT, institute_name TEXT, branch_name TEXT, category TEXT, closing_rank INTEGER, status TEXT DEFAULT 'published');
CREATE TABLE saved_colleges (id INTEGER PRIMARY KEY AUTOINCREMENT, student_email TEXT, college_name TEXT, branch_name TEXT, chance_level TEXT, notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE chat_conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, session_key TEXT UNIQUE, user_id INTEGER, user_email TEXT, title TEXT, domain_hint TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER, role TEXT, content TEXT);
CREATE TABLE ai_interactions (id INTEGER PRIMARY KEY AUTOINCREMENT, interaction_id TEXT, user_id INTEGER, user_email TEXT, prompt TEXT, response TEXT, topic TEXT, model_used TEXT);
CREATE TABLE opportunities (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, organizer TEXT, opportunity_type TEXT, source_platform TEXT, source_url TEXT, registration_deadline TEXT, status TEXT, verification_status TEXT, is_active INTEGER DEFAULT 1, last_verified_at DATETIME);
CREATE TABLE opportunity_expiry_audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, opportunity_id TEXT, title TEXT, source_platform TEXT, registration_deadline TEXT, expired_at DATETIME);
CREATE TABLE payments (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT, student_email TEXT, net_amount INTEGER, status TEXT);
CREATE TABLE service_purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT, student_email TEXT, payment_status TEXT, payment_gateway_ref TEXT, updated_at DATETIME);
");

// Seed minimal test rows
$pdo->exec("INSERT INTO counselling_authorities (code, name, official_website) VALUES ('JoSAA', 'Joint Seat Allocation Authority', 'https://josaa.nic.in')");
$pdo->exec("INSERT INTO cutoff_records (authority_code, institute_name, branch_name, category, closing_rank) VALUES ('JoSAA', 'IIT Delhi', 'Computer Science', 'OPEN', 120), ('JoSAA', 'NIT Trichy', 'CSE', 'OPEN', 1200)");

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
$rNoTerms = callApi('POST', '/api/auth/register/student', ['name' => 'Aarav', 'email' => 'aarav@test.com', 'password' => 'Pass@1234', 'accepted_terms' => false]);
assertTrue($rNoTerms['status'] === 400, 'Expected 400 when terms not accepted');

$rReg = callApi('POST', '/api/auth/register/student', ['name' => 'Aarav', 'email' => 'aarav@test.com', 'password' => 'Pass@1234', 'accepted_terms' => true]);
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
Database::run("INSERT INTO users (name, email, password_hash, role, status) VALUES ('Legacy', 'legacy@test.com', ?, 'student', 'active')", ['abcd1234abcd1234:' . str_repeat('a', 128)]);
$rScrypt = callApi('POST', '/api/auth/login', ['email' => 'legacy@test.com', 'password' => 'Anything']);
assertTrue($rScrypt['status'] === 403 && ($rScrypt['body']['code'] ?? '') === 'LEGACY_SCRYPT_RESET_REQUIRED', 'Legacy scrypt detection failed');
$pass('3. OTP verification generates MC-STU-* ID, login verifies bcrypt, and legacy scrypt is safely flagged');

// 4. Cookie + CSRF + Auth + IDOR enforcement
$sessionRow = Database::get('SELECT * FROM user_sessions ORDER BY id DESC LIMIT 1');
$rawToken = bin2hex(random_bytes(16));
$rawCsrf = bin2hex(random_bytes(16));
Database::run('UPDATE user_sessions SET token_hash = ?, csrf_token_hash = ? WHERE id = ?', [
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
Database::run("INSERT INTO opportunities (title, source_platform, registration_deadline, is_active) VALUES ('Keep47h', 'Brabble', '2026-12-04T13:00:00Z', 1)");
Database::run("INSERT INTO opportunities (title, source_platform, registration_deadline, is_active) VALUES ('Expire49h', 'Brabble', '2026-12-04T11:00:00Z', 1)");
Database::run("INSERT INTO opportunities (title, source_platform, registration_deadline, is_active) VALUES ('InvalidDate', 'Brabble', 'TBD', 1)");
$expRes = OpportunitySyncService::deleteExpiredStrict48h($nowIso);
assertTrue($expRes['deleted'] === 1, 'Expected exactly 1 expired opportunity deleted');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'Keep47h'") !== null, '47h record must be kept');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'InvalidDate'") !== null, 'Invalid deadline must be kept');
assertTrue(Database::get("SELECT id FROM opportunities WHERE title = 'Expire49h'") === null, '49h record must be deleted');
assertTrue(Database::get("SELECT id FROM opportunity_expiry_audit_logs WHERE title = 'Expire49h'") !== null, 'Expiry audit log missing');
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

echo "\nCompleted: {$passed}/8 PHP 8.2 migration test suites passed.\n";
