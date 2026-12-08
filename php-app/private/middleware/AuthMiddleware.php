<?php
declare(strict_types=1);

/**
 * Stateful Session, HttpOnly Cookie, Double-Submit CSRF, and RBAC Middleware.
 */
final class AuthMiddleware
{
    public static function isHttps(array $server): bool
    {
        if (!empty($server['HTTPS']) && strtolower((string)$server['HTTPS']) !== 'off') {
            return true;
        }
        $xfp = strtolower((string)($server['HTTP_X_FORWARDED_PROTO'] ?? ''));
        return str_contains($xfp, 'https');
    }

    public static function hashToken(string $raw): string
    {
        $secret = (string)(Env::get('APP_SECRET') ?: Env::get('SESSION_SECRET') ?: '');
        $banned = [
            '',
            'mycollegio-dev-secret-do-not-use-in-prod',
            'change-this-to-a-cryptographically-strong-random-secret',
        ];
        if (in_array($secret, $banned, true) || strlen($secret) < 32) {
            throw new RuntimeException('FATAL: APP_SECRET or SESSION_SECRET must be configured (>= 32 chars).');
        }
        return hash_hmac('sha256', $raw, $secret);
    }

    public static function issueSessionCookies(string $sessionToken, string $csrfToken, array $server): void
    {
        if (headers_sent()) {
            return;
        }
        $secure = self::isHttps($server);
        setcookie('mc_session', $sessionToken, [
            'expires' => time() + 86400 * 7,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        setcookie('mc_csrf', $csrfToken, [
            'expires' => time() + 86400 * 7,
            'path' => '/',
            'secure' => $secure,
            'httponly' => false,
            'samesite' => 'Lax',
        ]);
    }

    public static function clearSessionCookies(array $server): void
    {
        if (headers_sent()) {
            return;
        }
        $secure = self::isHttps($server);
        setcookie('mc_session', '', ['expires' => time() - 3600, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
        setcookie('mc_csrf', '', ['expires' => time() - 3600, 'path' => '/', 'secure' => $secure, 'httponly' => false, 'samesite' => 'Lax']);
    }

    public static function resolveUser(array $cookies, array $headers): array
    {
        $token = $cookies['mc_session'] ?? '';
        $authSource = $token !== '' ? 'cookie' : 'none';
        if ($token === '' && !empty($headers['authorization'])) {
            $auth = (string)$headers['authorization'];
            if (str_starts_with($auth, 'Bearer ')) {
                $token = trim(substr($auth, 7));
                $authSource = 'bearer';
            }
        }
        if ($token === '') {
            return ['user' => null, 'session' => null, 'authSource' => 'none'];
        }

        $tokenHash = self::hashToken($token);
        $session = Database::get(
            'SELECT * FROM user_sessions WHERE token_jti = ? AND revoked = 0',
            [$tokenHash]
        );
        if (!$session) {
            return ['user' => null, 'session' => null, 'authSource' => 'none'];
        }
        $expiresTs = strtotime((string)$session['expires_at']);
        if ($expiresTs !== false && $expiresTs < time()) {
            return ['user' => null, 'session' => null, 'authSource' => 'none'];
        }

        $user = Database::get('SELECT * FROM users WHERE id = ?', [$session['user_id']]);
        if (!$user || ($user['status'] ?? 'active') !== 'active') {
            return ['user' => null, 'session' => null, 'authSource' => 'none'];
        }
        unset($user['password_hash']);

        $isAdminRole = in_array($user['role'] ?? '', ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'], true);
        $idleLimitMins = $isAdminRole
            ? max(1, (int)Env::get('ADMIN_IDLE_MINUTES', '30'))
            : (!empty($session['remember_me']) ? 43200 : max(1, (int)Env::get('SESSION_IDLE_MINUTES', '120')));

        if (!empty($session['last_activity_at'])) {
            $lastActTs = strtotime((string)$session['last_activity_at']);
            if ($lastActTs !== false && (time() - $lastActTs) > ($idleLimitMins * 60)) {
                Database::run('UPDATE user_sessions SET revoked = 1 WHERE id = ?', [$session['id']]);
                return ['user' => null, 'session' => null, 'authSource' => 'none'];
            }
        }

        Database::run('UPDATE user_sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ?', [$session['id']]);
        return ['user' => $user, 'session' => $session, 'authSource' => $authSource];
    }

    public static function enforceCsrf(string $method, string $path, array $authContext, array $cookies, array $headers): void
    {
        $upper = strtoupper($method);
        if (in_array($upper, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }
        if ($path === '/api/payments/webhook') {
            return; // Uses HMAC-SHA256 x-razorpay-signature
        }
        if ($authContext['authSource'] !== 'cookie' || !$authContext['session']) {
            return;
        }
        $headerToken = (string)($headers['x-csrf-token'] ?? '');
        $cookieToken = (string)($cookies['mc_csrf'] ?? '');
        if ($headerToken === '' || $cookieToken === '' || !hash_equals($cookieToken, $headerToken)) {
            Response::error('Invalid or missing CSRF token.', 403);
        }
        $sessionCsrfHash = (string)($authContext['session']['csrf_token_hash'] ?? '');
        if ($sessionCsrfHash !== '' && !hash_equals($sessionCsrfHash, self::hashToken($headerToken))) {
            Response::error('CSRF token mismatch for active session.', 403);
        }
    }

    public static function requireAuth(?array $user): array
    {
        if (!$user) {
            Response::error('Authentication required.', 401);
        }
        return $user;
    }

    public static function requireRole(?array $user, array $roles): array
    {
        $u = self::requireAuth($user);
        if (!in_array($u['role'] ?? '', $roles, true)) {
            Response::error('Forbidden: insufficient role permissions.', 403);
        }
        return $u;
    }

    public static function getDashboardPathForRole(?string $role): string
    {
        return match ($role) {
            'senior' => '/mentor-dashboard.html',
            'admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin' => '/admin.html',
            default => '/student-dashboard.html',
        };
    }

    /**
     * Evaluate server-side HTML access for protected dashboard pages.
     * Returns ['action' => 'allow'|'redirect'|'deny', 'status' => int, 'location' => ?string, 'file' => ?string]
     */
    public static function checkDashboardAccess(string $uriPath, ?array $user): array
    {
        $adminRoles = ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'];
        $path = '/' . ltrim((string)(parse_url($uriPath, PHP_URL_PATH) ?: '/'), '/');

        $routeMap = [
            '/student-dashboard' => ['roles' => ['student'], 'file' => 'dashboard.html'],
            '/student-dashboard.html' => ['roles' => ['student'], 'file' => 'dashboard.html'],
            '/dashboard' => ['roles' => array_merge(['student', 'senior'], $adminRoles), 'file' => 'dashboard.html', 'redirectByRole' => true],
            '/dashboard.html' => ['roles' => array_merge(['student', 'senior'], $adminRoles), 'file' => 'dashboard.html', 'redirectByRole' => true],
            '/mentor-dashboard' => ['roles' => ['senior'], 'file' => 'mentor-dashboard.html'],
            '/mentor-dashboard.html' => ['roles' => ['senior'], 'file' => 'mentor-dashboard.html'],
            '/admin-dashboard' => ['roles' => $adminRoles, 'file' => 'admin.html'],
            '/admin-dashboard.html' => ['roles' => $adminRoles, 'file' => 'admin.html'],
            '/admin' => ['roles' => $adminRoles, 'file' => 'admin.html'],
            '/admin.html' => ['roles' => $adminRoles, 'file' => 'admin.html'],
        ];

        if (!isset($routeMap[$path])) {
            return ['action' => 'not_found', 'status' => 404, 'location' => null, 'file' => null];
        }

        if (!$user) {
            return [
                'action' => 'redirect',
                'status' => 302,
                'location' => '/index.html?authRequired=1&redirect=' . rawurlencode($uriPath),
                'file' => null,
            ];
        }

        $role = (string)($user['role'] ?? 'student');
        if ((int)($user['email_verified'] ?? 0) !== 1 && !in_array($role, ['admin', 'super_admin'], true)) {
            return ['action' => 'redirect', 'status' => 302, 'location' => '/index.html?verifyRequired=1', 'file' => null];
        }

        $cfg = $routeMap[$path];
        if (!in_array($role, $cfg['roles'], true)) {
            return [
                'action' => 'deny',
                'status' => 403,
                'location' => self::getDashboardPathForRole($role),
                'file' => null,
            ];
        }

        if ($role === 'senior' && ($user['approval_status'] ?? 'approved') !== 'approved') {
            return ['action' => 'redirect', 'status' => 302, 'location' => '/mentor-pending.html', 'file' => null];
        }

        if (!empty($cfg['redirectByRole']) && $role !== 'student') {
            return ['action' => 'redirect', 'status' => 302, 'location' => self::getDashboardPathForRole($role), 'file' => null];
        }

        return ['action' => 'allow', 'status' => 200, 'location' => null, 'file' => $cfg['file']];
    }
}
