<?php
declare(strict_types=1);

/**
 * Official Admission Announcements Synchronization Service (PHP 8.2).
 * Fetches from official counselling portal URLs via HttpClient with TLS verification
 * and performs idempotent upserts into official_announcements.
 * Never deletes valid cached notices when an external provider fails.
 */
final class AnnouncementsSyncService
{
    public static function syncAll(string $triggeredBy = 'cron_12h'): array
    {
        $lockName = 'mycollegio_sync_announcements';
        if (!Database::advisoryLock($lockName, 1)) {
            return ['skipped' => true, 'reason' => 'Announcements sync already in progress'];
        }

        try {
            $authorities = Database::all('SELECT code, name, official_website FROM counselling_authorities WHERE is_active = 1 AND official_website IS NOT NULL LIMIT 15');
            $checked = 0;
            $upserted = 0;
            $errors = [];

            foreach ($authorities as $auth) {
                $url = trim((string)($auth['official_website'] ?? ''));
                $code = (string)$auth['code'];
                if ($url === '' || !str_starts_with($url, 'http')) {
                    continue;
                }
                $checked++;
                try {
                    $resp = HttpClient::request('GET', $url, ['Accept' => 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'], null, 10);
                    if (!$resp['ok']) {
                        $errors[] = "{$code}: HTTP {$resp['status']}";
                        continue;
                    }
                    $items = self::extractNoticesFromHtml((string)$resp['body'], $code, $url);
                    foreach ($items as $item) {
                        $existing = Database::get(
                            'SELECT id FROM official_announcements WHERE authority_code = ? AND title = ? LIMIT 1',
                            [$code, $item['title']]
                        );
                        if ($existing) {
                            Database::run(
                                'UPDATE official_announcements SET official_source_url = ?, last_verified_at = CURRENT_TIMESTAMP WHERE id = ?',
                                [$item['url'], $existing['id']]
                            );
                        } else {
                            $checksum = hash('sha256', $code . '|' . $item['title'] . '|' . $item['url']);
                            Database::run(
                                "INSERT INTO official_announcements (source_key, source_name, authority_code, exam_or_counselling, title, description, announcement_category, published_date, official_source_url, checksum, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, 'Counselling Update', CURDATE(), ?, ?, CURRENT_TIMESTAMP)",
                                [strtolower($code), $code . ' Official Portal', $code, $code, $item['title'], $item['summary'], $item['url'], $checksum]
                            );
                        }
                        $upserted++;
                    }
                } catch (Throwable $e) {
                    $errors[] = "{$code}: " . $e->getMessage();
                    Logger::log('warn', 'Announcement source fetch failed; cached notices preserved', ['authority' => $code, 'error' => $e->getMessage()]);
                }
            }

            $total = Database::get('SELECT COUNT(*) AS cnt FROM official_announcements');
            return [
                'triggeredBy' => $triggeredBy,
                'sourcesChecked' => $checked,
                'upserted' => $upserted,
                'cachedCount' => (int)($total['cnt'] ?? 0),
                'errors' => $errors,
            ];
        } finally {
            Database::advisoryUnlock($lockName);
        }
    }

    public static function extractNoticesFromHtml(string $html, string $authorityCode, string $baseUrl): array
    {
        $notices = [];
        if (preg_match_all('/<a\s+[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)<\/a>/is', $html, $matches, PREG_SET_ORDER)) {
            $seen = [];
            foreach ($matches as $m) {
                $href = trim($m[1]);
                $text = Security::sanitizeText(strip_tags(html_entity_decode($m[2], ENT_QUOTES | ENT_HTML5, 'UTF-8')), 220);
                if (strlen($text) < 18) {
                    continue;
                }
                if (!preg_match('/(schedule|notice|round|allotment|seat|registration|result|counselling|brochure|merit|cutoff|admit|exam)/i', $text)) {
                    continue;
                }
                $key = strtolower($text);
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $resolvedUrl = str_starts_with($href, 'http') ? $href : rtrim($baseUrl, '/') . '/' . ltrim($href, '/');
                $notices[] = [
                    'title' => $text,
                    'summary' => "Official {$authorityCode} update verified from portal.",
                    'url' => $resolvedUrl,
                ];
                if (count($notices) >= 5) {
                    break;
                }
            }
        }
        return $notices;
    }
}
