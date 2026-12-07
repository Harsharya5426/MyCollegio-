<?php
declare(strict_types=1);

/**
 * Auth Controller preserving registration, pending_registrations, Email-only OTP,
 * auto-generated Enrollment/Mentor IDs, login, logout, /me, /csrf, and role-upgrade.
 */
final class AuthController
{
    private static function generateUniqueCode(string $role): string
    {
        $prefix = $role === 'senior' ? 'MC-MNT-' : 'MC-STU-';
        $rand = strtoupper(bin2hex(random_bytes(3)));
        return $prefix . gmdate('y') . '-' . $rand;
    }

    public static function csrf(array $authContext, array $cookies, array $server): mixed
    {
        $csrf = $cookies['mc_csrf'] ?? '';
        if ($csrf === '') {
            $csrf = bin2hex(random_bytes(24));
            $secure = AuthMiddleware::isHttps($server);
            if (!headers_sent()) {
                setcookie('mc_csrf', $csrf, [
                    'expires' => time() + 86400 * 7,
                    'path' => '/',
                    'secure' => $secure,
                    'httponly' => false,
                    'samesite' => 'Lax',
                ]);
            }
        }
        return Response::json(['success' => true, 'csrfToken' => $csrf]);
    }

    public static function register(array $body, string $roleOverride = ''): mixed
    {
        $role = $roleOverride ?: (string)($body['role'] ?? 'student');
        if (!in_array($role, ['student', 'senior'], true)) {
            return Response::error('Invalid registration role.', 400);
        }
        $acceptedTerms = !empty($body['accepted_terms']) || !empty($body['terms_accepted']);
        if (!$acceptedTerms) {
            return Response::error('You must accept the Terms & Conditions to register.', 400);
        }

        $name = Security::sanitizeText($body['name'] ?? '', 120);
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');

        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return Response::error('Valid full name and email address are required.', 400);
        }
        if (strlen($password) < 8) {
            return Response::error('Password must be at least 8 characters.', 400);
        }

        $existingUser = Database::get('SELECT id FROM users WHERE email = ?', [$email]);
        if ($existingUser) {
            return Response::error('An account with this email already exists.', 409);
        }

        $passwordHash = PasswordService::hash($password);
        $otp = (string)random_int(100000, 999999);
        $otpHash = AuthMiddleware::hashToken($otp);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 600);
        $regToken = bin2hex(random_bytes(16));
        $payloadJson = json_encode($body, JSON_UNESCAPED_UNICODE);

        Database::run('DELETE FROM pending_registrations WHERE email = ? AND status != ?', [$email, 'verified']);
        Database::run(
            'INSERT INTO pending_registrations (registration_token, email, role, full_name, password_hash, otp_hash, otp_expires_at, accepted_terms, payload_json, status) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
            [$regToken, $email, $role, $name, $passwordHash, $otpHash, $expiresAt, $payloadJson, 'pending_otp']
        );

        $delivery = OtpDeliveryService::sendEmailOtp($email, $name, $otp, 'Registration');
        Database::run(
            'UPDATE pending_registrations SET email_delivery_status = ?, brevo_message_id = ? WHERE registration_token = ?',
            [$delivery['status'], $delivery['messageId'] ?? null, $regToken]
        );

        return Response::json([
            'success' => true,
            'message' => 'Verification OTP sent to your email address.',
            'email' => $email,
            'registration_token' => $regToken,
            'email_delivery' => $delivery,
        ], 201);
    }

    public static function verifyRegistrationOtp(array $body, array $server): mixed
    {
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $otp = trim((string)($body['otp'] ?? ''));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $otp === '') {
            return Response::error('Email and 6-digit OTP are required.', 400);
        }

        $pending = Database::get(
            'SELECT * FROM pending_registrations WHERE email = ? ORDER BY id DESC LIMIT 1',
            [$email]
        );
        if (!$pending) {
            return Response::error('No pending registration found for this email.', 404);
        }
        if ((int)($pending['attempts'] ?? 0) >= 5) {
            return Response::error('Too many invalid OTP attempts. Please request a new code.', 429);
        }
        if (strtotime((string)$pending['otp_expires_at']) < time()) {
            return Response::error('OTP has expired. Please request a new code.', 400);
        }

        $expectedHash = (string)$pending['otp_hash'];
        if (!hash_equals($expectedHash, AuthMiddleware::hashToken($otp))) {
            Database::run('UPDATE pending_registrations SET attempts = attempts + 1 WHERE id = ?', [$pending['id']]);
            return Response::error('Invalid OTP code.', 400);
        }

        $user = Database::transaction(static function () use ($pending): array {
            $existing = Database::get('SELECT * FROM users WHERE email = ?', [$pending['email']]);
            if ($existing) {
                return $existing;
            }
            $role = (string)$pending['role'];
            $studentId = $role === 'student' ? self::generateUniqueCode('student') : null;
            $mentorId = $role === 'senior' ? self::generateUniqueCode('senior') : null;
            $approvalStatus = $role === 'senior' ? 'pending' : 'approved';

            Database::run(
                'INSERT INTO users (name, email, password_hash, role, student_id, mentor_id, email_verified, status, approval_status) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
                [$pending['full_name'], $pending['email'], $pending['password_hash'], $role, $studentId, $mentorId, 'active', $approvalStatus]
            );
            $created = Database::get('SELECT * FROM users WHERE email = ?', [$pending['email']]);
            Database::run("UPDATE pending_registrations SET status = 'verified' WHERE id = ?", [$pending['id']]);
            return $created;
        });

        return self::createSessionResponse($user, $server);
    }

    public static function login(array $body, array $server): mixed
    {
        $email = strtolower(trim((string)($body['email'] ?? $body['identifier'] ?? '')));
        $password = (string)($body['password'] ?? '');
        if ($email === '' || $password === '') {
            return Response::error('Email and password are required.', 400);
        }

        $user = Database::get('SELECT * FROM users WHERE email = ?', [$email]);
        if (!$user) {
            return Response::error('Invalid email or password.', 401);
        }

        $check = PasswordService::verify($password, (string)($user['password_hash'] ?? ''));
        if ($check['legacyScrypt']) {
            return Response::error('Password migration required for legacy account. Please use Forgot Password to set a new password.', 403, ['code' => 'LEGACY_SCRYPT_RESET_REQUIRED']);
        }
        if (!$check['valid']) {
            return Response::error('Invalid email or password.', 401);
        }
        if ($check['needsRehash']) {
            Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [PasswordService::hash($password), $user['id']]);
        }
        if (($user['status'] ?? 'active') !== 'active') {
            return Response::error('Account is pending approval or inactive.', 403);
        }

        return self::createSessionResponse($user, $server);
    }

    private static function createSessionResponse(array $user, array $server): mixed
    {
        $sessionToken = bin2hex(random_bytes(32));
        $csrfToken = bin2hex(random_bytes(24));
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 86400 * 7);

        Database::run(
            'INSERT INTO user_sessions (user_id, token_hash, csrf_token_hash, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
            [
                $user['id'],
                AuthMiddleware::hashToken($sessionToken),
                AuthMiddleware::hashToken($csrfToken),
                $server['REMOTE_ADDR'] ?? 'unknown',
                substr((string)($server['HTTP_USER_AGENT'] ?? ''), 0, 250),
                $expiresAt,
            ]
        );

        AuthMiddleware::issueSessionCookies($sessionToken, $csrfToken, $server);
        unset($user['password_hash']);

        return Response::json([
            'success' => true,
            'pendingApproval' => (($user['role'] ?? '') === 'senior' && ($user['approval_status'] ?? 'approved') !== 'approved'),
            'user' => $user,
            'csrfToken' => $csrfToken,
        ]);
    }

    public static function logout(array $authContext, array $server): mixed
    {
        if (!empty($authContext['session']['id'])) {
            Database::run('UPDATE user_sessions SET revoked = 1 WHERE id = ?', [$authContext['session']['id']]);
        }
        AuthMiddleware::clearSessionCookies($server);
        return Response::json(['success' => true, 'message' => 'Logged out.']);
    }

    public static function me(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        return Response::json(['success' => true, 'user' => $user]);
    }
}
