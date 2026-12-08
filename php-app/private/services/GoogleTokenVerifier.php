<?php
declare(strict_types=1);

/**
 * Cryptographic Google ID-Token (JWT RS256) Verifier using Google JWKS (ext-openssl).
 * Zero external Composer dependencies required; safe for MilesWeb shared hosting.
 */
final class GoogleTokenVerifier
{
    /** @var callable|null Optional test hook returning JWKS array ['keys' => [...]] */
    public static $jwksFetcher = null;

    public static function resetForTests(): void
    {
        self::$jwksFetcher = null;
    }

    public static function verify(string $idToken, ?int $nowTs = null): array
    {
        $token = trim($idToken);
        if ($token === '') {
            throw new InvalidArgumentException('Google ID token is required.');
        }

        $parts = explode('.', $token);
        if (count($parts) !== 3 || $parts[0] === '' || $parts[1] === '' || $parts[2] === '') {
            throw new InvalidArgumentException('Malformed Google ID token.');
        }

        $headerJson = self::base64UrlDecode($parts[0]);
        $payloadJson = self::base64UrlDecode($parts[1]);
        $signature = self::base64UrlDecode($parts[2]);

        $header = $headerJson !== null ? json_decode($headerJson, true) : null;
        $payload = $payloadJson !== null ? json_decode($payloadJson, true) : null;
        if (!is_array($header) || !is_array($payload) || $signature === null || $signature === '') {
            throw new InvalidArgumentException('Invalid Google ID token encoding.');
        }

        if (($header['alg'] ?? '') !== 'RS256') {
            throw new RuntimeException('Unsupported Google ID token algorithm.');
        }
        $kid = (string)($header['kid'] ?? '');
        if ($kid === '') {
            throw new RuntimeException('Missing key identifier (kid) in Google ID token.');
        }

        $clientId = trim((string)Env::get('GOOGLE_CLIENT_ID', ''));
        if ($clientId === '') {
            throw new RuntimeException('Google Sign-In is not configured on the server.');
        }

        $jwks = self::fetchJwks();
        $jwk = null;
        foreach ($jwks['keys'] ?? [] as $k) {
            if (is_array($k) && ($k['kid'] ?? '') === $kid && ($k['kty'] ?? '') === 'RSA') {
                $jwk = $k;
                break;
            }
        }
        if ($jwk === null || empty($jwk['n']) || empty($jwk['e'])) {
            throw new RuntimeException('Unable to match Google signing key.');
        }

        $pem = self::jwkToPem((string)$jwk['n'], (string)$jwk['e']);
        $signingInput = $parts[0] . '.' . $parts[1];
        $ok = openssl_verify($signingInput, $signature, $pem, OPENSSL_ALGO_SHA256);
        if ($ok !== 1) {
            throw new RuntimeException('Invalid Google ID token signature.');
        }

        $now = $nowTs ?? time();
        $iss = (string)($payload['iss'] ?? '');
        if (!in_array($iss, ['https://accounts.google.com', 'accounts.google.com'], true)) {
            throw new RuntimeException('Invalid Google ID token issuer.');
        }

        $aud = (string)($payload['aud'] ?? '');
        if (!hash_equals($clientId, $aud)) {
            throw new RuntimeException('Google ID token audience mismatch.');
        }

        $exp = $payload['exp'] ?? null;
        if (!is_int($exp) && !is_float($exp) && !ctype_digit((string)$exp)) {
            throw new RuntimeException('Missing expiration in Google ID token.');
        }
        if ((int)$exp <= $now) {
            throw new RuntimeException('Google ID token has expired.');
        }

        $iat = $payload['iat'] ?? null;
        if (!is_int($iat) && !is_float($iat) && !ctype_digit((string)$iat)) {
            throw new RuntimeException('Missing issued-at timestamp in Google ID token.');
        }
        if ((int)$iat > ($now + 300)) {
            throw new RuntimeException('Google ID token issued-at timestamp is invalid.');
        }

        $emailVerified = $payload['email_verified'] ?? false;
        if ($emailVerified !== true && $emailVerified !== 'true') {
            throw new RuntimeException('Google account email is not verified.');
        }

        $email = strtolower(trim((string)($payload['email'] ?? '')));
        $sub = trim((string)($payload['sub'] ?? ''));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $sub === '') {
            throw new RuntimeException('Google ID token missing verified email or subject.');
        }

        return [
            'email' => $email,
            'sub' => $sub,
            'name' => Security::sanitizeText((string)($payload['name'] ?? ''), 120),
        ];
    }

    private static function fetchJwks(): array
    {
        if (self::$jwksFetcher !== null) {
            $res = (self::$jwksFetcher)();
            if (!is_array($res) || empty($res['keys'])) {
                throw new RuntimeException('Google JWKS unavailable.');
            }
            return $res;
        }

        $resp = HttpClient::request(
            'GET',
            'https://www.googleapis.com/oauth2/v3/certs',
            ['Accept' => 'application/json'],
            null,
            10,
            ['www.googleapis.com']
        );
        if (!$resp['ok']) {
            throw new RuntimeException('Failed to fetch Google JWKS.');
        }
        $data = json_decode($resp['body'], true);
        if (!is_array($data) || empty($data['keys'])) {
            throw new RuntimeException('Invalid Google JWKS response.');
        }
        return $data;
    }

    private static function base64UrlDecode(string $b64): ?string
    {
        $rem = strlen($b64) % 4;
        if ($rem > 0) {
            $b64 .= str_repeat('=', 4 - $rem);
        }
        $decoded = base64_decode(strtr($b64, '-_', '+/'), true);
        return $decoded === false ? null : $decoded;
    }

    public static function jwkToPem(string $nB64, string $eB64): string
    {
        $n = self::base64UrlDecode($nB64);
        $e = self::base64UrlDecode($eB64);
        if ($n === null || $e === null || $n === '' || $e === '') {
            throw new RuntimeException('Invalid RSA JWK parameters.');
        }
        if ((ord($n[0]) & 0x80) !== 0) {
            $n = "\x00" . $n;
        }
        if ((ord($e[0]) & 0x80) !== 0) {
            $e = "\x00" . $e;
        }

        $mod = "\x02" . self::asn1Len(strlen($n)) . $n;
        $exp = "\x02" . self::asn1Len(strlen($e)) . $e;
        $rsaSeq = "\x30" . self::asn1Len(strlen($mod . $exp)) . $mod . $exp;
        $bitString = "\x03" . self::asn1Len(strlen($rsaSeq) + 1) . "\x00" . $rsaSeq;
        // rsaEncryption OID (1.2.840.113549.1.1.1) + NULL
        $algId = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $spki = "\x30" . self::asn1Len(strlen($algId . $bitString)) . $algId . $bitString;

        return "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($spki), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
    }

    private static function asn1Len(int $len): string
    {
        if ($len < 0x80) {
            return chr($len);
        }
        $out = '';
        while ($len > 0) {
            $out = chr($len & 0xff) . $out;
            $len >>= 8;
        }
        return chr(0x80 | strlen($out)) . $out;
    }
}
