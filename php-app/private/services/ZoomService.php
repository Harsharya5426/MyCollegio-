<?php
declare(strict_types=1);

/**
 * Zoom Server-to-Server OAuth Service (PHP 8.2).
 * Never exposes ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET to frontend.
 */
final class ZoomService
{
    private static ?string $cachedToken = null;
    private static int $tokenExpiry = 0;

    public static function isConfigured(): bool
    {
        return Env::get('ZOOM_ACCOUNT_ID', '') !== ''
            && Env::get('ZOOM_CLIENT_ID', '') !== ''
            && Env::get('ZOOM_CLIENT_SECRET', '') !== '';
    }

    public static function getAccessToken(): ?string
    {
        if (!self::isConfigured()) {
            return null;
        }
        if (self::$cachedToken !== null && time() < (self::$tokenExpiry - 60)) {
            return self::$cachedToken;
        }
        $accountId = (string)Env::get('ZOOM_ACCOUNT_ID', '');
        $clientId = (string)Env::get('ZOOM_CLIENT_ID', '');
        $clientSecret = (string)Env::get('ZOOM_CLIENT_SECRET', '');
        $authHeader = base64_encode("{$clientId}:{$clientSecret}");
        $url = 'https://zoom.us/oauth/token?grant_type=account_credentials&account_id=' . rawurlencode($accountId);

        try {
            $resp = HttpClient::request('POST', $url, [
                'Authorization' => 'Basic ' . $authHeader,
                'Content-Type' => 'application/x-www-form-urlencoded',
            ], '', 12, ['zoom.us']);
            if ($resp['ok']) {
                $data = json_decode($resp['body'], true);
                if (!empty($data['access_token'])) {
                    self::$cachedToken = (string)$data['access_token'];
                    self::$tokenExpiry = time() + (int)($data['expires_in'] ?? 3600);
                    return self::$cachedToken;
                }
            }
        } catch (Throwable $e) {
            Logger::log('warn', 'Zoom OAuth token fetch failed', ['error' => $e->getMessage()]);
        }
        return null;
    }

    public static function createMeeting(array $params): array
    {
        $token = self::getAccessToken();
        $topic = (string)($params['topic'] ?? ('MyCollegio 1-on-1: ' . ($params['mentorName'] ?? 'Mentor') . ' & ' . ($params['studentName'] ?? 'Student')));
        $duration = max(15, (int)($params['duration'] ?? 30));

        if ($token !== null) {
            $dtStr = trim((string)($params['sessionDate'] ?? '') . ' ' . (string)($params['sessionTime'] ?? ''));
            $ts = strtotime($dtStr);
            $startIso = gmdate('Y-m-d\TH:i:s\Z', $ts !== false ? $ts : time());
            $payload = json_encode([
                'topic' => $topic,
                'type' => 2,
                'start_time' => $startIso,
                'duration' => $duration,
                'timezone' => 'Asia/Kolkata',
                'settings' => [
                    'host_video' => true,
                    'participant_video' => true,
                    'join_before_host' => false,
                    'mute_upon_entry' => true,
                    'waiting_room' => true,
                    'approval_type' => 2,
                ],
            ], JSON_UNESCAPED_SLASHES);

            try {
                $resp = HttpClient::request('POST', 'https://api.zoom.us/v2/users/me/meetings', [
                    'Authorization' => 'Bearer ' . $token,
                    'Content-Type' => 'application/json',
                ], $payload ?: '{}', 15, ['api.zoom.us']);
                if ($resp['ok']) {
                    $parsed = json_decode($resp['body'], true);
                    if (!empty($parsed['id']) && !empty($parsed['join_url'])) {
                        return [
                            'meetingId' => (string)$parsed['id'],
                            'joinUrl' => (string)$parsed['join_url'],
                            'startUrl' => (string)($parsed['start_url'] ?? $parsed['join_url']),
                            'passcode' => (string)($parsed['password'] ?? 'mycollegio'),
                            'isOfficial' => true,
                            'status' => 'scheduled',
                        ];
                    }
                }
            } catch (Throwable $e) {
                Logger::log('warn', 'Zoom meeting creation failed; using fallback', ['error' => $e->getMessage()]);
            }
        }

        $fallbackId = 'zm_' . bin2hex(random_bytes(5));
        return [
            'meetingId' => $fallbackId,
            'joinUrl' => "https://zoom.us/j/{$fallbackId}",
            'startUrl' => "https://zoom.us/s/{$fallbackId}",
            'passcode' => 'mycollegio',
            'isOfficial' => false,
            'status' => 'scheduled_fallback',
        ];
    }
}
