<?php
declare(strict_types=1);

/**
 * Auth, Password Recovery, Admin 2FA, Profiles & Account Controller (PHP 8.2).
 * Preserves Node.js /api/auth/* contracts and MariaDB 11.4 schema compatibility.
 */
final class AuthController
{
    private const ADMIN_ROLES = ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'];

    private static function generateUniqueCode(string $role): string
    {
        $prefix = $role === 'senior' ? 'MC-MNT-' : 'MC-STU-';
        $rand = strtoupper(bin2hex(random_bytes(3)));
        return $prefix . gmdate('y') . '-' . $rand;
    }

    private static function validatePasswordStrength(string $password): ?string
    {
        if (strlen($password) < 8) {
            return 'Password must be at least 8 characters long.';
        }
        if (!preg_match('/[A-Z]/', $password) || !preg_match('/[a-z]/', $password) || !preg_match('/\d/', $password)) {
            return 'Password must include at least one uppercase letter, one lowercase letter, and one number.';
        }
        return null;
    }

    private static function isProd(): bool
    {
        return strtolower((string)(Env::get('APP_ENV') ?? Env::get('NODE_ENV') ?? 'production')) === 'production';
    }

    private static function maskEmail(string $email): string
    {
        $parts = explode('@', $email, 2);
        if (count($parts) !== 2) {
            return '***';
        }
        $local = $parts[0];
        $vis = strlen($local) <= 2 ? substr($local, 0, 1) : substr($local, 0, 2);
        return $vis . str_repeat('*', max(2, strlen($local) - strlen($vis))) . '@' . $parts[1];
    }

    private static function calculateProfileCompletion(array $u): int
    {
        $fields = ['name', 'email', 'phone', 'home_state', 'exam', 'rank', 'category', 'target_college'];
        $filled = 0;
        foreach ($fields as $f) {
            if (isset($u[$f]) && $u[$f] !== '' && $u[$f] !== null) {
                $filled++;
            }
        }
        return max(25, (int)round(($filled / count($fields)) * 100));
    }

    private static function buildIdentity(array $user): array
    {
        $role = (string)($user['role'] ?? 'student');
        return [
            'role' => $role,
            'studentId' => $user['student_id'] ?? null,
            'mentorId' => $user['mentor_id'] ?? null,
            'dreamCollege' => $user['target_college'] ?? '',
            'emailVerified' => (int)($user['email_verified'] ?? 0) === 1,
            'approvalStatus' => $user['approval_status'] ?? 'approved',
        ];
    }

    public static function csrf(array $authContext, array $cookies, array $server): mixed
    {
        $csrf = $cookies['mc_csrf'] ?? '';
        if ($csrf === '' || strlen($csrf) < 16) {
            $csrf = bin2hex(random_bytes(24));
        }
        $secure = AuthMiddleware::isHttps($server);
        if (!headers_sent()) {
            setcookie('mc_csrf', $csrf, [
                'expires' => time() + 86400,
                'path' => '/',
                'secure' => $secure,
                'httponly' => false,
                'samesite' => 'Lax',
            ]);
        }
        return Response::json(['success' => true, 'csrfToken' => $csrf]);
    }

    public static function register(array $body, string $roleOverride = '', array $server = []): mixed
    {
        $role = $roleOverride ?: (string)($body['role'] ?? 'student');
        if ($role === 'mentor') {
            $role = 'senior';
        }
        if (!in_array($role, ['student', 'senior'], true)) {
            return Response::error('Invalid registration role.', 400);
        }
        $acceptedTerms = !empty($body['accepted_terms']) || !empty($body['terms_accepted']) || !empty($body['termsAccepted']);
        if (!$acceptedTerms) {
            return Response::error('You must accept the Terms & Conditions to register.', 400);
        }

        $name = Security::sanitizeText($body['name'] ?? $body['fullName'] ?? $body['full_name'] ?? '', 120);
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $rawMobile = trim((string)($body['mobile_number'] ?? $body['mobileNumber'] ?? $body['phone'] ?? ''));
        $mobileDigits = preg_replace('/\D+/', '', $rawMobile) ?? '';
        $password = (string)($body['password'] ?? '');
        $confirmPassword = $body['confirmPassword'] ?? $body['confirm_password'] ?? null;
        $dreamCollege = Security::sanitizeText($body['dream_college'] ?? $body['dreamCollege'] ?? $body['college_name'] ?? $body['collegeName'] ?? '', 200);
        $termsVersion = Security::sanitizeText($body['terms_version'] ?? $body['termsVersion'] ?? '2026.1', 32) ?: '2026.1';
        $privacyVersion = Security::sanitizeText($body['privacy_version'] ?? $body['privacyVersion'] ?? '2026.1', 32) ?: '2026.1';

        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return Response::error('Valid full name and email address are required.', 400);
        }
        if (strlen($mobileDigits) < 10 || strlen($mobileDigits) > 15) {
            return Response::error('Valid 10-15 digit mobile number is required.', 400);
        }
        if ($pwdErr = self::validatePasswordStrength($password)) {
            return Response::error($pwdErr, 400);
        }
        if ($confirmPassword !== null && $password !== (string)$confirmPassword) {
            return Response::error('Password confirmation does not match.', 400);
        }

        $existingUser = Database::get('SELECT id FROM users WHERE email = ? OR phone = ?', [$email, $mobileDigits]);
        if ($existingUser) {
            return Response::error('An account with this email or mobile number already exists.', 409);
        }

        $passwordHash = PasswordService::hash($password);
        $otp = (string)random_int(100000, 999999);
        $otpHash = AuthMiddleware::hashToken($otp);
        $nowUtc = gmdate('Y-m-d H:i:s');
        $otpExpiresAt = gmdate('Y-m-d H:i:s', time() + 600);
        $pendingExpiresAt = gmdate('Y-m-d H:i:s', time() + 86400);
        $regToken = bin2hex(random_bytes(24));
        $regTokenHash = AuthMiddleware::hashToken($regToken);
        $safeBody = $body;
        unset($safeBody['password'], $safeBody['confirmPassword'], $safeBody['confirm_password']);
        $payloadJson = json_encode($safeBody, JSON_UNESCAPED_UNICODE);

        Database::run('DELETE FROM pending_registrations WHERE email = ? AND consumed_at IS NULL', [$email]);
        $ins = Database::run(
            'INSERT INTO pending_registrations (role, full_name, email, mobile_number, password_hash, dream_college, payload_json, terms_accepted, terms_version, privacy_version, terms_accepted_at, verification_token_hash, otp_hash, otp_expires_at, attempts, max_attempts, last_sent_at, email_verified, email_delivery_status, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 0, 5, ?, 0, ?, ?)',
            [$role, $name, $email, $mobileDigits, $passwordHash, $dreamCollege, $payloadJson, $termsVersion, $privacyVersion, $nowUtc, $regTokenHash, $otpHash, $otpExpiresAt, $nowUtc, 'pending', $pendingExpiresAt]
        );

        $delivery = OtpDeliveryService::sendEmailOtp($email, $name, $otp, 'Registration');
        Database::run(
            'UPDATE pending_registrations SET email_delivery_status = ?, brevo_message_id = ? WHERE id = ?',
            [$delivery['status'], $delivery['messageId'] ?? null, $ins['lastID']]
        );
        Logger::audit(null, $email, $role, 'auth.registration_pending', 'pending_registration', (string)$ins['lastID'], 'success', ['deliveryStatus' => $delivery['status']], $server['REMOTE_ADDR'] ?? null);

        return Response::json([
            'success' => true,
            'message' => 'Verification OTP sent to your email address.',
            'email' => $email,
            'maskedEmail' => self::maskEmail($email),
            'pendingRegistrationId' => $ins['lastID'],
            'registration_token' => $regToken,
            'email_delivery' => $delivery,
        ], 201);
    }

    public static function registerAdminDisabled(): mixed
    {
        return Response::error(
            'Public administrator registration is disabled. Administrators must be provisioned by an authorized super-administrator.',
            403
        );
    }

    public static function resendRegistrationOtp(array $body, array $server = []): mixed
    {
        $email = strtolower(trim((string)($body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return Response::error('Valid email address is required.', 400);
        }

        $existingPermanent = Database::get('SELECT id FROM users WHERE email = ? AND email_verified = 1', [$email]);
        if ($existingPermanent) {
            return Response::error('Email is already verified. Please log in.', 400);
        }

        $pending = Database::get(
            'SELECT * FROM pending_registrations WHERE email = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
            [$email]
        );
        if (!$pending) {
            return Response::error('Pending registration not found. Please register first.', 404);
        }

        if (!empty($pending['last_sent_at'])) {
            $lastTs = strtotime((string)$pending['last_sent_at'] . (str_contains((string)$pending['last_sent_at'], 'Z') ? '' : ' UTC'));
            if ($lastTs !== false) {
                $elapsed = time() - $lastTs;
                if ($elapsed < 60) {
                    $wait = 60 - $elapsed;
                    return Response::error("Please wait {$wait} seconds before requesting a new OTP.", 429);
                }
            }
        }

        $otp = (string)random_int(100000, 999999);
        $otpHash = AuthMiddleware::hashToken($otp);
        $otpExpiresAt = gmdate('Y-m-d H:i:s', time() + 600);
        $nowUtc = gmdate('Y-m-d H:i:s');

        Database::run(
            'UPDATE pending_registrations SET otp_hash = ?, otp_expires_at = ?, attempts = 0, resend_count = resend_count + 1, last_sent_at = ? WHERE id = ?',
            [$otpHash, $otpExpiresAt, $nowUtc, $pending['id']]
        );

        $delivery = OtpDeliveryService::sendEmailOtp($email, (string)$pending['full_name'], $otp, 'Registration');
        Database::run(
            'UPDATE pending_registrations SET email_delivery_status = ?, brevo_message_id = ? WHERE id = ?',
            [$delivery['status'], $delivery['messageId'] ?? null, $pending['id']]
        );
        Logger::audit(null, $email, (string)$pending['role'], 'auth.registration_otp_resent', 'pending_registration', (string)$pending['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);

        return Response::json([
            'success' => true,
            'challengeId' => $pending['id'],
            'expiresAt' => $otpExpiresAt,
            'maskedEmail' => self::maskEmail($email),
            'delivery' => ['email' => $delivery],
        ]);
    }

    public static function verifyRegistrationOtp(array $body, array $server): mixed
    {
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $otp = trim((string)($body['otp'] ?? ''));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $otp === '') {
            return Response::error('Email and 6-digit OTP are required.', 400);
        }

        $pending = Database::get(
            'SELECT * FROM pending_registrations WHERE email = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
            [$email]
        );
        if (!$pending) {
            return Response::error('No pending registration found for this email.', 404);
        }
        $maxAttempts = (int)($pending['max_attempts'] ?? 5);
        if ((int)($pending['attempts'] ?? 0) >= $maxAttempts) {
            return Response::error('Too many invalid OTP attempts. Please request a new code.', 429);
        }
        $pendingExp = strtotime((string)($pending['expires_at'] ?? '') . ' UTC');
        if ($pendingExp !== false && $pendingExp < time()) {
            return Response::error('Pending registration has expired. Please register again.', 400);
        }
        if (strtotime((string)$pending['otp_expires_at'] . ' UTC') < time()) {
            return Response::error('OTP has expired. Please request a new code.', 400);
        }

        $expectedHash = (string)$pending['otp_hash'];
        if (!hash_equals($expectedHash, AuthMiddleware::hashToken($otp))) {
            Database::run('UPDATE pending_registrations SET attempts = attempts + 1 WHERE id = ?', [$pending['id']]);
            return Response::error('Invalid OTP code.', 400);
        }

        $user = Database::transaction(static function () use ($pending): ?array {
            $consume = Database::run(
                'UPDATE pending_registrations SET email_verified = 1, consumed_at = CURRENT_TIMESTAMP WHERE id = ? AND consumed_at IS NULL',
                [$pending['id']]
            );
            if ($consume['changes'] !== 1) {
                return null;
            }
            $existing = Database::get('SELECT * FROM users WHERE email = ?', [$pending['email']]);
            if ($existing) {
                return $existing;
            }
            $role = (string)$pending['role'];
            $studentId = $role === 'student' ? self::generateUniqueCode('student') : null;
            $mentorId = $role === 'senior' ? self::generateUniqueCode('senior') : null;
            $approvalStatus = $role === 'senior' ? 'pending' : 'approved';

            Database::run(
                'INSERT INTO users (name, email, phone, password_hash, role, student_id, mentor_id, target_college, email_verified, status, approval_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
                [$pending['full_name'], $pending['email'], $pending['mobile_number'] ?? null, $pending['password_hash'], $role, $studentId, $mentorId, $pending['dream_college'] ?? '', 'active', $approvalStatus]
            );
            return Database::get('SELECT * FROM users WHERE email = ?', [$pending['email']]);
        });

        if ($user === null) {
            return Response::error('Registration OTP has already been consumed.', 409);
        }

        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.register_verified', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return self::createSessionResponse($user, $server, false, ['activated' => true]);
    }

    public static function login(array $body, array $server, ?string $portalRole = null): mixed
    {
        $rawIdent = trim((string)($body['identifier'] ?? $body['email'] ?? ''));
        $cleanIdent = strtolower($rawIdent);
        $upperIdent = strtoupper($rawIdent);
        $password = (string)($body['password'] ?? '');
        $rememberMe = !empty($body['rememberMe']) || !empty($body['remember_me']);
        $roleFilter = $portalRole ?? (isset($body['role']) && $body['role'] !== '' ? (string)$body['role'] : null);

        if ($cleanIdent === '' || $password === '') {
            return Response::error('Email / Registered Login ID and password are required.', 400);
        }

        $user = Database::get(
            'SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? OR UPPER(student_id) = ? OR UPPER(mentor_id) = ?',
            [$cleanIdent, $cleanIdent, $upperIdent, $upperIdent]
        );
        if (!$user) {
            Logger::loginActivity(null, $cleanIdent, $roleFilter ?? 'unknown', 'login_failed', 'failure', 'Account not found', $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
            return Response::error('Account not found! Please register first to access your dashboard.', 404, ['code' => 'ACCOUNT_NOT_FOUND']);
        }

        if (!empty($user['locked_until'])) {
            $lockTs = strtotime((string)$user['locked_until'] . ' UTC');
            if ($lockTs !== false && $lockTs > time()) {
                Logger::loginActivity((int)$user['id'], $cleanIdent, (string)$user['role'], 'login_blocked_locked', 'blocked', 'Account temporarily locked', $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
                return Response::error('Account temporarily locked due to repeated failed login attempts. Please try again in 15 minutes.', 429);
            }
        }

        $status = (string)($user['status'] ?? 'active');
        if (in_array($status, ['suspended', 'deactivated', 'deleted'], true)) {
            Logger::loginActivity((int)$user['id'], $cleanIdent, (string)$user['role'], 'login_blocked_status', 'blocked', "Status: {$status}", $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
            return Response::error($status === 'suspended' ? 'Your account has been suspended.' : 'Your account has been deactivated.', 403);
        }

        $check = PasswordService::verify($password, (string)($user['password_hash'] ?? ''));
        if ($check['legacyScrypt']) {
            Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.login_legacy_scrypt', 'user', (string)$user['id'], 'blocked', [], $server['REMOTE_ADDR'] ?? null);
            return Response::error('Password migration required for legacy account. Please use Forgot Password to set a new password.', 403, ['code' => 'LEGACY_SCRYPT_RESET_REQUIRED']);
        }
        if (!$check['valid']) {
            $nextFails = ((int)($user['failed_login_attempts'] ?? 0)) + 1;
            $lockUntil = $nextFails >= 5 ? gmdate('Y-m-d H:i:s', time() + 900) : null;
            Database::run('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?', [$nextFails, $lockUntil, $user['id']]);
            Logger::loginActivity((int)$user['id'], $cleanIdent, (string)$user['role'], $lockUntil ? 'account_locked' : 'login_failed', $lockUntil ? 'blocked' : 'failure', $lockUntil ? '5 consecutive failed attempts' : 'Invalid password', $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
            Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.login_failed', 'user', (string)$user['id'], 'failure', [], $server['REMOTE_ADDR'] ?? null);
            return Response::error(
                $lockUntil ? 'Too many failed login attempts. Account locked for 15 minutes.' : 'Invalid email or password.',
                $lockUntil ? 429 : 401
            );
        }

        if ($roleFilter !== null) {
            $normReq = $roleFilter === 'mentor' ? 'senior' : $roleFilter;
            $allowed = $normReq === 'admin'
                ? in_array($user['role'], self::ADMIN_ROLES, true)
                : ($user['role'] === $normReq);
            if (!$allowed) {
                Logger::loginActivity((int)$user['id'], $cleanIdent, (string)$user['role'], 'login_role_mismatch', 'blocked', "Attempted {$roleFilter} portal", $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
                return Response::error("Access denied. This account cannot sign in through the {$roleFilter} portal.", 403);
            }
        }

        if ((int)($user['email_verified'] ?? 0) !== 1 && !in_array($user['role'], ['admin', 'super_admin'], true)) {
            return Response::error('Registration is incomplete. Please verify your email before logging in.', 403, ['code' => 'EMAIL_NOT_VERIFIED']);
        }

        if ($check['needsRehash']) {
            Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [PasswordService::hash($password), $user['id']]);
        }
        Database::run('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [$user['id']]);

        // Administrator 2FA challenge step
        if (in_array($user['role'], ['admin', 'super_admin'], true)) {
            $challengeId = '2fa_' . bin2hex(random_bytes(16));
            $twoFaOtp = (string)random_int(100000, 999999);
            $otpHash = AuthMiddleware::hashToken($twoFaOtp);
            $expiresAt = gmdate('Y-m-d H:i:s', time() + 300);

            Database::run(
                "INSERT INTO two_factor_challenges (challenge_id, user_id, otp_hash, method, expires_at, ip_address) VALUES (?, ?, ?, 'email_otp', ?, ?)",
                [$challengeId, $user['id'], $otpHash, $expiresAt, $server['REMOTE_ADDR'] ?? null]
            );
            $delivery = OtpDeliveryService::sendEmailOtp((string)$user['email'], (string)$user['name'], $twoFaOtp, 'Admin 2FA');
            Logger::loginActivity((int)$user['id'], $cleanIdent, (string)$user['role'], 'admin_2fa_sent', 'success', null, $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
            Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.admin_2fa_sent', 'two_factor_challenge', $challengeId, 'success', ['deliveryStatus' => $delivery['status']], $server['REMOTE_ADDR'] ?? null);

            $resp = [
                'success' => true,
                'requires2FA' => true,
                'challengeId' => $challengeId,
                'method' => 'email_otp',
                'message' => 'Two-factor authentication code sent to your registered administrator email.',
            ];
            if (!self::isProd()) {
                $resp['dev2faOtp'] = $twoFaOtp;
            }
            return Response::json($resp);
        }

        Logger::loginActivity((int)$user['id'], $cleanIdent, (string)$user['role'], 'login_success', 'success', null, $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.login', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return self::createSessionResponse($user, $server, $rememberMe);
    }

    public static function adminLogin(array $body, array $server): mixed
    {
        return self::login($body, $server, 'admin');
    }

    public static function verifyAdminTwoFactor(array $body, array $server): mixed
    {
        $challengeId = trim((string)($body['challengeId'] ?? $body['challenge_id'] ?? ''));
        $otp = trim((string)($body['otp'] ?? ''));
        $rememberMe = !empty($body['rememberMe']) || !empty($body['remember_me']);
        if ($challengeId === '' || $otp === '') {
            return Response::error('Challenge ID and 2FA code are required.', 400);
        }

        $ch = Database::get('SELECT * FROM two_factor_challenges WHERE challenge_id = ? AND verified = 0', [$challengeId]);
        if (!$ch) {
            return Response::error('Invalid or already used 2FA challenge.', 401);
        }
        if (strtotime((string)$ch['expires_at'] . ' UTC') < time()) {
            return Response::error('2FA verification code has expired. Please sign in again.', 401);
        }
        if ((int)($ch['attempts'] ?? 0) >= 5) {
            return Response::error('Too many invalid 2FA attempts. Please start login again.', 429);
        }

        if (!hash_equals((string)$ch['otp_hash'], AuthMiddleware::hashToken($otp))) {
            Database::run('UPDATE two_factor_challenges SET attempts = attempts + 1 WHERE id = ?', [$ch['id']]);
            Logger::loginActivity((int)$ch['user_id'], null, 'admin', 'admin_2fa_failed', 'failure', 'Incorrect 2FA code', $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
            return Response::error('Invalid 2FA verification code.', 401);
        }

        $user = Database::transaction(static function () use ($ch): ?array {
            $upd = Database::run('UPDATE two_factor_challenges SET verified = 1 WHERE id = ? AND verified = 0', [$ch['id']]);
            if ($upd['changes'] !== 1) {
                return null;
            }
            return Database::get('SELECT * FROM users WHERE id = ?', [$ch['user_id']]);
        });

        if (!$user || ($user['status'] ?? 'active') !== 'active' || !in_array($user['role'] ?? '', ['admin', 'super_admin'], true)) {
            return Response::error('Administrator account unavailable or challenge already consumed.', 403);
        }

        try {
            Database::run('UPDATE admin_profiles SET last_2fa_at = CURRENT_TIMESTAMP WHERE user_id = ?', [$user['id']]);
        } catch (Throwable) {
            // admin_profiles row may not exist for seeded admins
        }

        Logger::loginActivity((int)$user['id'], (string)($user['email'] ?? $user['username']), (string)$user['role'], 'admin_2fa_verified', 'success', null, $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
        Logger::audit((int)$user['id'], (string)($user['email'] ?? $user['username']), (string)$user['role'], 'auth.admin_2fa_verified', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return self::createSessionResponse($user, $server, $rememberMe);
    }

    public static function verifyEmail(array $body, array $server = []): mixed
    {
        $raw = trim((string)($body['token'] ?? $body['otp'] ?? ''));
        $emailHint = isset($body['email']) ? strtolower(trim((string)$body['email'])) : null;
        if ($raw === '') {
            return Response::error('Verification token or OTP is required.', 400);
        }
        $hash = AuthMiddleware::hashToken($raw);

        $row = Database::get(
            'SELECT * FROM email_verification_tokens WHERE (token_hash = ? OR otp_hash = ?) AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
            [$hash, $hash]
        );
        if (!$row && $emailHint !== null) {
            $row = Database::get(
                'SELECT * FROM email_verification_tokens WHERE LOWER(email) = ? AND otp_hash = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
                [$emailHint, $hash]
            );
        }
        if (!$row) {
            return Response::error('Invalid or already used verification token.', 400);
        }
        if (strtotime((string)$row['expires_at'] . ' UTC') < time()) {
            return Response::error('Verification token has expired.', 400);
        }

        $user = Database::transaction(static function () use ($row): ?array {
            $upd = Database::run('UPDATE email_verification_tokens SET consumed_at = CURRENT_TIMESTAMP WHERE id = ? AND consumed_at IS NULL', [$row['id']]);
            if ($upd['changes'] !== 1) {
                return null;
            }
            Database::run('UPDATE users SET email_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$row['user_id']]);
            return Database::get('SELECT * FROM users WHERE id = ?', [$row['user_id']]);
        });
        if (!$user) {
            return Response::error('Verification token already consumed.', 409);
        }
        unset($user['password_hash']);
        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.email_verified', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return Response::json(['success' => true, 'user' => $user, 'message' => 'Email verified successfully.']);
    }

    public static function resendVerification(array $body, array $server = []): mixed
    {
        $email = strtolower(trim((string)($body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return Response::error('Valid email address is required.', 400);
        }
        $user = Database::get('SELECT * FROM users WHERE LOWER(email) = ?', [$email]);
        if (!$user) {
            return Response::json(['success' => true, 'message' => 'If an unverified account exists, a verification code has been sent.']);
        }
        if ((int)($user['email_verified'] ?? 0) === 1) {
            return Response::error('Email is already verified.', 400);
        }

        $recent = Database::get('SELECT created_at FROM email_verification_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1', [$user['id']]);
        if ($recent && !empty($recent['created_at'])) {
            $lastTs = strtotime((string)$recent['created_at'] . ' UTC');
            if ($lastTs !== false && (time() - $lastTs) < 60) {
                return Response::error('Please wait before requesting another verification email.', 429);
            }
        }

        $otp = (string)random_int(100000, 999999);
        $rawToken = bin2hex(random_bytes(24));
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 86400);
        Database::run(
            'INSERT INTO email_verification_tokens (user_id, email, token_hash, otp_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
            [$user['id'], $email, AuthMiddleware::hashToken($rawToken), AuthMiddleware::hashToken($otp), $expiresAt]
        );
        $delivery = OtpDeliveryService::sendEmailOtp($email, (string)$user['name'], $otp, 'Email Verification');
        Logger::audit((int)$user['id'], $email, (string)$user['role'], 'auth.verification_resent', 'user', (string)$user['id'], 'success', ['deliveryStatus' => $delivery['status']], $server['REMOTE_ADDR'] ?? null);

        return Response::json([
            'success' => true,
            'message' => 'Verification code sent to your email.',
            'email_delivery' => $delivery,
        ]);
    }

    public static function forgotPassword(array $body, array $server = []): mixed
    {
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $genericMsg = 'If an account matches this email, reset instructions have been issued.';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return Response::json(['success' => true, 'message' => $genericMsg]);
        }

        $user = Database::get("SELECT * FROM users WHERE LOWER(email) = ? AND status != 'deleted'", [$email]);
        if (!$user) {
            return Response::json(['success' => true, 'message' => $genericMsg]);
        }

        $recent = Database::get('SELECT created_at FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1', [$user['id']]);
        if ($recent && !empty($recent['created_at'])) {
            $lastTs = strtotime((string)$recent['created_at'] . ' UTC');
            if ($lastTs !== false && (time() - $lastTs) < 60) {
                return Response::error('Please wait 60 seconds before requesting another password reset.', 429);
            }
        }

        $rawOtp = (string)random_int(100000, 999999);
        $resetHash = AuthMiddleware::hashToken($rawOtp);
        $expires = gmdate('Y-m-d H:i:s', time() + 1800);

        Database::transaction(static function () use ($user, $email, $resetHash, $expires): void {
            Database::run('UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL', [$user['id']]);
            Database::run(
                'UPDATE users SET reset_token_hash = ?, reset_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [$resetHash, $expires, $user['id']]
            );
            Database::run(
                'INSERT INTO password_reset_tokens (user_id, email, token_hash, expires_at) VALUES (?, ?, ?, ?)',
                [$user['id'], $email, $resetHash, $expires]
            );
        });

        OtpDeliveryService::sendEmailOtp($email, (string)($user['name'] ?? $email), $rawOtp, 'Password Reset');
        Logger::loginActivity((int)$user['id'], $email, (string)$user['role'], 'password_reset_requested', 'success', null, $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
        Logger::audit((int)$user['id'], $email, (string)$user['role'], 'auth.password_reset_requested', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);

        $resp = ['success' => true, 'message' => $genericMsg];
        if (!self::isProd()) {
            $resp['resetToken'] = $rawOtp;
        }
        return Response::json($resp);
    }

    public static function resetPassword(array $body, array $server = []): mixed
    {
        $token = trim((string)($body['token'] ?? $body['otp'] ?? ''));
        $newPassword = (string)($body['newPassword'] ?? $body['new_password'] ?? $body['password'] ?? '');
        $emailHint = isset($body['email']) ? strtolower(trim((string)$body['email'])) : '';

        if ($token === '') {
            return Response::error('Reset token or OTP is required.', 400);
        }
        if ($pwdErr = self::validatePasswordStrength($newPassword)) {
            return Response::error($pwdErr, 400);
        }

        $tokenHash = AuthMiddleware::hashToken($token);
        $resetRow = $emailHint !== ''
            ? Database::get('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND LOWER(email) = ? AND used_at IS NULL', [$tokenHash, $emailHint])
            : Database::get('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL', [$tokenHash]);

        if (!$resetRow) {
            return Response::error('Invalid or already used password reset token.', 400);
        }
        if (strtotime((string)$resetRow['expires_at'] . ' UTC') < time()) {
            return Response::error('Password reset token has expired.', 400);
        }

        $passwordHash = PasswordService::hash($newPassword);
        $user = Database::transaction(static function () use ($resetRow, $passwordHash): ?array {
            $consume = Database::run(
                'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ? AND used_at IS NULL',
                [$resetRow['id']]
            );
            if ($consume['changes'] !== 1) {
                return null;
            }
            $targetUser = Database::get('SELECT * FROM users WHERE id = ?', [$resetRow['user_id']]);
            if (!$targetUser) {
                return null;
            }
            Database::run(
                'UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, failed_login_attempts = 0, locked_until = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [$passwordHash, $targetUser['id']]
            );
            Database::run('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?', [$targetUser['id']]);
            return $targetUser;
        });

        if (!$user) {
            return Response::error('Password reset token has already been used.', 409);
        }

        Logger::loginActivity((int)$user['id'], (string)$user['email'], (string)$user['role'], 'password_reset_completed', 'success', null, $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.password_reset_completed', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);

        return Response::json([
            'success' => true,
            'message' => 'Password updated successfully. Please sign in with your new password.',
        ]);
    }

    public static function googleConfig(): mixed
    {
        $clientId = trim((string)Env::get('GOOGLE_CLIENT_ID', ''));
        return Response::json([
            'success' => true,
            'configured' => $clientId !== '',
            'clientId' => $clientId,
        ]);
    }

    public static function googleLogin(array $body, array $server = []): mixed
    {
        $idToken = trim((string)($body['idToken'] ?? $body['credential'] ?? ''));
        $role = isset($body['role']) && $body['role'] !== '' ? (string)$body['role'] : null;

        if ($idToken === '') {
            Logger::audit(null, null, 'unknown', 'auth.google_login_rejected', 'auth', 'missing_id_token', 'failure', [], $server['REMOTE_ADDR'] ?? null);
            return Response::error('Google ID token is required.', 400);
        }

        try {
            $verified = GoogleTokenVerifier::verify($idToken);
        } catch (InvalidArgumentException $e) {
            Logger::audit(null, null, 'unknown', 'auth.google_login_rejected', 'auth', 'malformed_id_token', 'failure', ['reason' => $e->getMessage()], $server['REMOTE_ADDR'] ?? null);
            return Response::error($e->getMessage(), 400);
        } catch (Throwable $e) {
            Logger::audit(null, null, 'unknown', 'auth.google_login_rejected', 'auth', 'invalid_id_token', 'failure', ['reason' => $e->getMessage()], $server['REMOTE_ADDR'] ?? null);
            return Response::error('Google authentication failed: ' . $e->getMessage(), 401);
        }

        // Identity comes strictly from the cryptographically verified Google token payload
        $email = $verified['email'];
        $googleId = $verified['sub'];

        $user = Database::get(
            "SELECT * FROM users WHERE status != 'deleted' AND (LOWER(email) = ? OR (google_id IS NOT NULL AND google_id = ?))",
            [$email, $googleId]
        );
        if (!$user) {
            return Response::error('Account not found! Please register first to access your dashboard.', 404);
        }
        if (($user['status'] ?? 'active') !== 'active') {
            return Response::error(($user['status'] ?? '') === 'suspended' ? 'Your account has been suspended.' : 'Your account has been deactivated.', 403);
        }
        if (!empty($user['password_hash']) && (int)($user['email_verified'] ?? 0) !== 1 && !in_array($user['role'], ['admin', 'super_admin'], true)) {
            return Response::error('Registration is incomplete. Please verify your email address before logging in.', 403, ['code' => 'EMAIL_NOT_VERIFIED']);
        }
        if ($role !== null) {
            $requested = $role === 'mentor' ? 'senior' : $role;
            $allowed = $requested === 'admin' ? in_array($user['role'], ['admin', 'super_admin'], true) : ($user['role'] === $requested);
            if (!$allowed) {
                return Response::error("Access denied. This account cannot sign in through the {$role} portal.", 403);
            }
        }
        if (($user['role'] ?? '') === 'senior' && ($user['approval_status'] ?? 'approved') !== 'approved') {
            return Response::error('Your mentor account is awaiting administrator approval.', 403, ['pendingApproval' => true]);
        }

        if (empty($user['google_id'])) {
            Database::run('UPDATE users SET google_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND google_id IS NULL', [$googleId, $user['id']]);
            $user['google_id'] = $googleId;
        }

        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.google_login', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return self::createSessionResponse($user, $server, false, ['isNewUser' => false]);
    }

    public static function demoLogin(array $body, array $server = []): mixed
    {
        if (self::isProd()) {
            return Response::error('Demo login is disabled in production.', 403);
        }
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $user = Database::get("SELECT * FROM users WHERE LOWER(email) = ? AND status = 'active'", [$email]);
        if (!$user) {
            return Response::error('Demo user not found.', 404);
        }
        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'auth.demo_login', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return self::createSessionResponse($user, $server);
    }

    private static function createSessionResponse(array $user, array $server, bool $rememberMe = false, array $extra = []): mixed
    {
        $sessionToken = bin2hex(random_bytes(32));
        $csrfToken = bin2hex(random_bytes(24));
        $ttlSec = $rememberMe ? (86400 * 30) : (86400 * 7);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + $ttlSec);
        $nowUtc = gmdate('Y-m-d H:i:s');

        Database::run(
            'INSERT INTO user_sessions (user_id, token_jti, csrf_token_hash, ip_address, user_agent, remember_me, last_activity_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $user['id'],
                AuthMiddleware::hashToken($sessionToken),
                AuthMiddleware::hashToken($csrfToken),
                $server['REMOTE_ADDR'] ?? 'unknown',
                substr((string)($server['HTTP_USER_AGENT'] ?? ''), 0, 250),
                $rememberMe ? 1 : 0,
                $nowUtc,
                $expiresAt,
            ]
        );

        AuthMiddleware::issueSessionCookies($sessionToken, $csrfToken, $server);
        unset($user['password_hash']);

        return Response::json(array_merge([
            'success' => true,
            'pendingApproval' => (($user['role'] ?? '') === 'senior' && ($user['approval_status'] ?? 'approved') !== 'approved'),
            'user' => $user,
            'identity' => self::buildIdentity($user),
            'csrfToken' => $csrfToken,
        ], $extra));
    }

    public static function logout(array $authContext, array $server): mixed
    {
        if (!empty($authContext['session']['id'])) {
            Database::run('UPDATE user_sessions SET revoked = 1 WHERE id = ?', [$authContext['session']['id']]);
            $u = $authContext['user'] ?? [];
            Logger::loginActivity(isset($u['id']) ? (int)$u['id'] : null, $u['email'] ?? null, $u['role'] ?? null, 'logout', 'success', null, $server['REMOTE_ADDR'] ?? null, $server['HTTP_USER_AGENT'] ?? null);
            Logger::audit(isset($u['id']) ? (int)$u['id'] : null, $u['email'] ?? null, $u['role'] ?? null, 'auth.logout', 'session', (string)$authContext['session']['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        }
        AuthMiddleware::clearSessionCookies($server);
        return Response::json(['success' => true, 'message' => 'Signed out cleanly.']);
    }

    public static function me(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        return Response::json(['success' => true, 'user' => $user, 'identity' => self::buildIdentity($user)]);
    }

    public static function getProfile(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        return Response::json(['success' => true, 'user' => $user, 'identity' => self::buildIdentity($user)]);
    }

    public static function updateProfile(array $authContext, array $body, array $server = []): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $name = isset($body['name']) ? Security::sanitizeText($body['name'], 120) : null;
        $phone = isset($body['phone']) ? (preg_replace('/\D+/', '', (string)$body['phone']) ?: null) : null;
        $homeState = isset($body['home_state']) ? Security::sanitizeText($body['home_state'], 80) : null;
        $exam = isset($body['exam']) ? Security::sanitizeText($body['exam'], 60) : null;
        $rank = isset($body['rank']) && $body['rank'] !== '' ? (int)$body['rank'] : null;
        $category = isset($body['category']) ? Security::sanitizeText($body['category'], 40) : null;
        $targetCollege = isset($body['target_college']) ? Security::sanitizeText($body['target_college'], 200) : null;
        $consent = isset($body['consent_accepted']) ? (int)(!empty($body['consent_accepted'])) : null;

        if ($rank !== null && ($rank < 1 || $rank > 2500000)) {
            return Response::error('Rank must be between 1 and 2,500,000.', 400);
        }

        Database::run(
            'UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), home_state = COALESCE(?, home_state), exam = COALESCE(?, exam), rank = COALESCE(?, rank), category = COALESCE(?, category), target_college = COALESCE(?, target_college), consent_accepted = COALESCE(?, consent_accepted), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [$name ?: null, $phone, $homeState, $exam, $rank, $category, $targetCollege, $consent, $user['id']]
        );
        $updated = Database::get('SELECT * FROM users WHERE id = ?', [$user['id']]);
        $completion = self::calculateProfileCompletion($updated);
        Database::run('UPDATE users SET profile_completion = ? WHERE id = ?', [$completion, $user['id']]);
        $updated['profile_completion'] = $completion;
        unset($updated['password_hash']);

        Logger::audit((int)$user['id'], (string)$updated['email'], (string)$updated['role'], 'profile.updated', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return Response::json(['success' => true, 'user' => $updated, 'identity' => self::buildIdentity($updated)]);
    }

    public static function updateDreamCollege(array $authContext, array $body, array $server = []): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $dreamCollege = Security::sanitizeText($body['dreamCollege'] ?? $body['dream_college'] ?? '', 200);
        if ($dreamCollege === '' || strlen($dreamCollege) < 2) {
            return Response::error('Dream college name is required.', 400);
        }
        Database::transaction(static function () use ($user, $dreamCollege): void {
            Database::run('UPDATE users SET target_college = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$dreamCollege, $user['id']]);
            try {
                Database::run('UPDATE student_profiles SET dream_college = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?', [$dreamCollege, $user['id']]);
            } catch (Throwable) {
                // student_profiles row optional
            }
        });
        $updated = Database::get('SELECT * FROM users WHERE id = ?', [$user['id']]);
        unset($updated['password_hash']);
        Logger::audit((int)$user['id'], (string)$updated['email'], (string)$updated['role'], 'profile.dream_college_updated', 'user', (string)$user['id'], 'success', ['dreamCollege' => $dreamCollege], $server['REMOTE_ADDR'] ?? null);
        return Response::json(['success' => true, 'user' => $updated, 'identity' => self::buildIdentity($updated)]);
    }

    public static function roleUpgrade(array $authContext, array $body, array $server): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $role = (string)($body['role'] ?? '');
        if (!in_array($role, ['student', 'senior', 'admin', 'counsellor'], true)) {
            return Response::error('Invalid target role requested.', 400);
        }
        if (in_array($role, ['admin', 'counsellor'], true)) {
            $expected = (string)Env::get('ADMIN_PASSCODE', '');
            $provided = trim((string)($body['passcode'] ?? ''));
            if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
                return Response::error('Administrator verification passcode is required or incorrect.', 403);
            }
        }

        Database::transaction(static function () use ($user, $role, $body): void {
            if ($role === 'senior') {
                $profile = is_array($body['profileData'] ?? null) ? $body['profileData'] : [];
                $existing = Database::get('SELECT id FROM seniors WHERE email = ?', [$user['email']]);
                if ($existing) {
                    Database::run(
                        'UPDATE seniors SET college_name = COALESCE(?, college_name), branch = COALESCE(?, branch), year_of_study = COALESCE(?, year_of_study) WHERE id = ?',
                        [$profile['college_name'] ?? null, $profile['branch'] ?? null, $profile['year_of_study'] ?? null, $existing['id']]
                    );
                } else {
                    Database::run(
                        'INSERT INTO seniors (user_id, name, email, phone, college_name, branch, year_of_study, is_verified) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
                        [$user['id'], $user['name'], $user['email'], $user['phone'] ?? null, $profile['college_name'] ?? 'Top Autonomous Institute', $profile['branch'] ?? 'Computer Science & Engineering', $profile['year_of_study'] ?? '3rd Year']
                    );
                }
            }
            Database::run('UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$role, $user['id']]);
            Database::run('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?', [$user['id']]);
        });

        $updated = Database::get('SELECT * FROM users WHERE id = ?', [$user['id']]);
        Logger::audit((int)$user['id'], (string)$updated['email'], (string)$updated['role'], 'auth.role_upgraded', 'user', (string)$user['id'], 'success', ['newRole' => $role], $server['REMOTE_ADDR'] ?? null);
        return self::createSessionResponse($updated, $server);
    }

    public static function deleteAccount(array $authContext, array $server): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        Database::transaction(static function () use ($user): void {
            Database::run("UPDATE users SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [$user['id']]);
            Database::run('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?', [$user['id']]);
        });
        AuthMiddleware::clearSessionCookies($server);
        Logger::audit((int)$user['id'], (string)$user['email'], (string)$user['role'], 'account.deleted', 'user', (string)$user['id'], 'success', [], $server['REMOTE_ADDR'] ?? null);
        return Response::json(['success' => true, 'message' => 'Your account has been deactivated and scheduled for deletion.']);
    }
}
