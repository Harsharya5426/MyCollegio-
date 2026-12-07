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
        $secret = (string)Env::get('APP_SECRET', Env::get('SESSION_SECRET', 'mycollegio-dev-secret-do-not-use-in-prod'));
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
            'SELECT * FROM user_sessions WHERE token_hash = ? AND revoked = 0',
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

        Database::run('UPDATE user_sessions SET last_active_at = CURRENT_TIMESTAMP WHERE id = ?', [$session['id']]);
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
}
