<?php
declare(strict_types=1);

/**
 * Brabble.ai, API.sh, Unstop Sync + Strict 48-Hour UTC Expiry Rule.
 * - Never triggered by visitor page loads; runs via backend 6-hour cron.
 * - Preserves existing cached records if providers fail.
 */
final class OpportunitySyncService
{
    public static function deleteExpiredStrict48h(?string $nowUtcIso = null): array
    {
        $nowTs = $nowUtcIso ? strtotime($nowUtcIso) : time();
        $cutoffIso = gmdate('Y-m-d H:i:s', $nowTs - 48 * 3600);

        $rows = Database::all("SELECT id, title, registration_deadline, source_platform FROM opportunities WHERE registration_deadline IS NOT NULL AND registration_deadline != ''");
        $deleted = 0;

        foreach ($rows as $row) {
            $deadlineStr = trim((string)($row['registration_deadline'] ?? ''));
            $deadlineTs = strtotime($deadlineStr . (str_contains($deadlineStr, 'T') || str_contains($deadlineStr, ' ') ? '' : ' 23:59:59 UTC'));
            if ($deadlineTs === false) {
                continue; // Never delete records with invalid deadlines
            }
            // Strict rule: UTC now > deadline UTC + 48 hours
            if ($nowTs > ($deadlineTs + 48 * 3600)) {
                Database::run(
                    'INSERT INTO opportunity_expiry_audit_logs (opportunity_id, title, source_platform, registration_deadline, expired_at) VALUES (?, ?, ?, ?, ?)',
                    [(string)$row['id'], $row['title'] ?? 'Untitled', $row['source_platform'] ?? 'unknown', $deadlineStr, gmdate('Y-m-d H:i:s', $nowTs)]
                );
                Database::run('DELETE FROM opportunities WHERE id = ?', [$row['id']]);
                $deleted++;
            }
        }

        return ['deleted' => $deleted, 'cutoffUtc' => $cutoffIso];
    }

    public static function syncAll(string $triggeredBy = 'cron_6h'): array
    {
        $lockName = 'mycollegio_sync_opportunities';
        if (!Database::advisoryLock($lockName, 1)) {
            return ['skipped' => true, 'reason' => 'Sync already in progress'];
        }

        try {
            $summary = ['triggeredBy' => $triggeredBy, 'brabble' => 0, 'apish' => 0, 'errors' => []];

            $brabbleKey = (string)Env::get('BRABBLE_API_KEY', '');
            $brabbleUrl = (string)Env::get('BRABBLE_BASE_URL', 'https://brabble.ai/api/listings');
            if ($brabbleKey !== '') {
                $resp = HttpClient::request('GET', $brabbleUrl, ['Authorization' => 'Bearer ' . $brabbleKey, 'Accept' => 'application/json'], null, 15);
                if ($resp['ok']) {
                    $json = json_decode($resp['body'], true);
                    $items = $json['listings'] ?? $json['data'] ?? $json['items'] ?? [];
                    if (is_array($items)) {
                        $summary['brabble'] = self::upsertItems($items, 'Brabble');
                    }
                } else {
                    $summary['errors'][] = 'Brabble HTTP ' . $resp['status'];
                    Logger::log('warn', 'Brabble sync failed; cached records preserved', ['status' => $resp['status']]);
                }
            }

            $apishKey = (string)Env::get('APISH_API_KEY', '');
            $apishUrl = (string)Env::get('APISH_BASE_URL', 'https://api.api.sh/unstop/v1');
            if ($apishKey !== '') {
                $resp = HttpClient::request('GET', $apishUrl . '?page=1', ['x-api-key' => $apishKey, 'Accept' => 'application/json'], null, 15);
                if ($resp['ok']) {
                    $json = json_decode($resp['body'], true);
                    $items = $json['data'] ?? $json['items'] ?? [];
                    if (is_array($items)) {
                        $summary['apish'] = self::upsertItems($items, 'Unstop');
                    }
                } else {
                    $summary['errors'][] = 'API.sh HTTP ' . $resp['status'];
                    Logger::log('warn', 'API.sh sync failed; cached records preserved', ['status' => $resp['status']]);
                }
            }

            $expiry = self::deleteExpiredStrict48h();
            $summary['expiredDeleted'] = $expiry['deleted'];
            return $summary;
        } finally {
            Database::advisoryUnlock($lockName);
        }
    }

    private static function upsertItems(array $items, string $platform): int
    {
        $count = 0;
        foreach ($items as $item) {
            if (!is_array($item) || empty($item['title'])) {
                continue;
            }
            $title = Security::sanitizeText((string)$item['title'], 250);
            $url = (string)($item['url'] ?? $item['link'] ?? '');
            $deadline = (string)($item['deadline'] ?? $item['endDate'] ?? '');
            if ($deadline !== '' && ($ts = strtotime($deadline)) !== false && time() > ($ts + 48 * 3600)) {
                continue; // Prevent expired records from being re-imported as active
            }
            $existing = Database::get('SELECT id FROM opportunities WHERE title = ? AND source_platform = ? LIMIT 1', [$title, $platform]);
            if ($existing) {
                Database::run(
                    'UPDATE opportunities SET registration_deadline = COALESCE(NULLIF(?, \'\'), registration_deadline), source_url = COALESCE(NULLIF(?, \'\'), source_url), last_verified_at = CURRENT_TIMESTAMP WHERE id = ?',
                    [$deadline, $url, $existing['id']]
                );
            } else {
                Database::run(
                    'INSERT INTO opportunities (title, organizer, opportunity_type, source_platform, source_url, registration_deadline, status, verification_status, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)',
                    [$title, Security::sanitizeText((string)($item['organizer'] ?? $platform), 150), 'Hackathon', $platform, $url, $deadline, 'Open', 'verified']
                );
            }
            $count++;
        }
        return $count;
    }
}
