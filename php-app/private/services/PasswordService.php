<?php
declare(strict_types=1);

/**
 * Password Hashing & Verification Service (PHP 8.2).
 * - Uses PASSWORD_BCRYPT for new PHP-created accounts.
 * - Safely detects legacy Node.js scrypt hashes (`salt:128hex`) without silent bypass.
 */
final class PasswordService
{
    public static function hash(string $password): string
    {
        return password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    }

    public static function isLegacyScrypt(string $stored): bool
    {
        $parts = explode(':', $stored);
        return count($parts) === 2 && strlen($parts[0]) >= 16 && strlen($parts[1]) === 128 && ctype_xdigit($parts[1]);
    }

    /**
     * Returns ['valid' => bool, 'needsRehash' => bool, 'legacyScrypt' => bool]
     */
    public static function verify(string $password, string $storedHash): array
    {
        if ($storedHash === '') {
            return ['valid' => false, 'needsRehash' => false, 'legacyScrypt' => false];
        }
        if (
            str_starts_with($storedHash, '$2y$') ||
            str_starts_with($storedHash, '$2a$') ||
            str_starts_with($storedHash, '$2b$') ||
            str_starts_with($storedHash, '$argon2')
        ) {
            $ok = password_verify($password, $storedHash);
            $rehash = $ok && password_needs_rehash($storedHash, PASSWORD_BCRYPT, ['cost' => 12]);
            return ['valid' => $ok, 'needsRehash' => $rehash, 'legacyScrypt' => false];
        }
        if (self::isLegacyScrypt($storedHash)) {
            return ['valid' => false, 'needsRehash' => false, 'legacyScrypt' => true];
        }
        return ['valid' => false, 'needsRehash' => false, 'legacyScrypt' => false];
    }
}
