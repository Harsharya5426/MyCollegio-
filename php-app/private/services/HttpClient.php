<?php
declare(strict_types=1);

/**
 * Outbound cURL HTTP client with strict TLS verification, timeouts, and SSRF protection.
 */
final class HttpClient
{
    /** @var null|callable(string, string, array, ?string, int, array): array */
    public static $mockHandler = null;

    public static function resetForTests(): void
    {
        self::$mockHandler = null;
    }

    public static function request(
        string $method,
        string $url,
        array $headers = [],
        ?string $body = null,
        int $timeoutSec = 15,
        array $allowedHosts = []
    ): array {
        $parts = parse_url($url);
        if (!$parts || empty($parts['scheme']) || empty($parts['host'])) {
            throw new InvalidArgumentException('Invalid external URL.');
        }
        $scheme = strtolower($parts['scheme']);
        if (!in_array($scheme, ['https', 'http'], true)) {
            throw new InvalidArgumentException('Unsupported URL scheme.');
        }
        if (count($allowedHosts) > 0 && !in_array(strtolower($parts['host']), array_map('strtolower', $allowedHosts), true)) {
            throw new RuntimeException('Blocked outbound request to untrusted host.');
        }

        if (self::$mockHandler !== null) {
            return (self::$mockHandler)($method, $url, $headers, $body, $timeoutSec, $allowedHosts);
        }

        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Failed to initialize cURL.');
        }

        $formattedHeaders = [];
        foreach ($headers as $k => $v) {
            $formattedHeaders[] = "{$k}: {$v}";
        }

        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => strtoupper($method),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $formattedHeaders,
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_CONNECTTIMEOUT => min(8, $timeoutSec),
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_FOLLOWLOCATION => false,
        ]);

        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }

        $raw = curl_exec($ch);
        $errno = curl_errno($ch);
        $error = curl_error($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($errno !== 0 || $raw === false) {
            return ['ok' => false, 'status' => 0, 'body' => '', 'error' => $error ?: 'Outbound HTTP request failed'];
        }

        return [
            'ok' => $status >= 200 && $status < 300,
            'status' => $status,
            'body' => (string)$raw,
            'error' => null,
        ];
    }
}
