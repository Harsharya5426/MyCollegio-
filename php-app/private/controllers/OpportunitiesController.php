<?php
declare(strict_types=1);

/**
 * Opportunities, Competitions & Hackathons Controller (DB-cached reads + protected sync/save).
 */
final class OpportunitiesController
{
    private static function parseOpportunity(array $row): array
    {
        $row['sourceIds'] = json_decode((string)($row['source_ids'] ?? '{}'), true) ?: [];
        $row['sourceUrls'] = json_decode((string)($row['source_urls'] ?? '{}'), true) ?: [];
        $row['skills'] = json_decode((string)($row['skills'] ?? '[]'), true) ?: [];
        $row['sourceMetadata'] = json_decode((string)($row['source_metadata'] ?? '{}'), true) ?: [];
        $row['sourcePlatform'] = $row['source_platform'] ?? '';
        $row['originalRegistrationUrl'] = $row['original_registration_url'] ?? '';
        $row['opportunityType'] = $row['opportunity_type'] ?? 'Hackathon';
        $row['registrationStatus'] = $row['registration_status'] ?? 'Open';
        $row['registrationDeadline'] = $row['registration_deadline'] ?? null;
        $row['isFree'] = (bool)($row['is_free'] ?? 1);
        return $row;
    }

    public static function list(array $query, string $defaultType = ''): mixed
    {
        $search = trim((string)($query['search'] ?? $query['q'] ?? ''));
        $type = trim((string)($query['opportunity_type'] ?? $defaultType));
        $limit = min(100, max(1, (int)($query['limit'] ?? 30)));
        $page = max(1, (int)($query['page'] ?? 1));
        $offset = ($page - 1) * $limit;

        $where = ['(is_active IS NULL OR is_active = 1)'];
        $params = [];
        if ($type !== '' && strtoupper($type) !== 'ALL') {
            $where[] = 'opportunity_type = ?';
            $params[] = $type;
        }
        if (!empty($query['mode']) && strtolower((string)$query['mode']) !== 'all') {
            $where[] = 'LOWER(mode) = LOWER(?)';
            $params[] = (string)$query['mode'];
        }
        if ($search !== '') {
            $where[] = '(title LIKE ? OR organizer LIKE ? OR skills LIKE ?)';
            array_push($params, "%{$search}%", "%{$search}%", "%{$search}%");
        }

        $sql = 'SELECT * FROM opportunities WHERE ' . implode(' AND ', $where) . " ORDER BY is_featured DESC, registration_deadline ASC LIMIT {$limit} OFFSET {$offset}";
        $rows = array_map([self::class, 'parseOpportunity'], Database::all($sql, $params));
        return Response::json(['success' => true, 'count' => count($rows), 'opportunities' => $rows, 'hackathons' => $rows, 'page' => $page]);
    }

    public static function stats(): mixed
    {
        $nowSql = gmdate('Y-m-d H:i:s');
        $activeWhere = "(is_active IS NULL OR is_active = 1) AND (registration_status IS NULL OR registration_status NOT IN ('Expired', 'Closed')) AND (registration_deadline IS NULL OR registration_deadline > ?)";
        $tot = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE {$activeWhere}", [$nowSql]);
        $hack = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE opportunity_type = 'Hackathon' AND {$activeWhere}", [$nowSql]);
        $comp = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE opportunity_type != 'Hackathon' AND {$activeWhere}", [$nowSql]);
        $open = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE registration_status IN ('Open', 'Closing Soon') AND {$activeWhere}", [$nowSql]);
        $close = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE registration_status = 'Closing Soon' AND {$activeWhere}", [$nowSql]);
        $online = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE LOWER(mode) = 'online' AND {$activeWhere}", [$nowSql]);
        $free = Database::get("SELECT COUNT(*) AS cnt FROM opportunities WHERE is_free = 1 AND {$activeWhere}", [$nowSql]);

        $platformsRaw = Database::all("SELECT source_platform, COUNT(*) AS cnt FROM opportunities WHERE {$activeWhere} GROUP BY source_platform", [$nowSql]);
        $platforms = [];
        foreach ($platformsRaw as $p) {
            $platforms[(string)$p['source_platform']] = (int)$p['cnt'];
        }

        return Response::json([
            'success' => true,
            'stats' => [
                'totalOpportunities' => (int)($tot['cnt'] ?? 0),
                'totalHackathons' => (int)($hack['cnt'] ?? 0),
                'totalCompetitions' => (int)($comp['cnt'] ?? 0),
                'openRegistrations' => (int)($open['cnt'] ?? 0),
                'closingSoon' => (int)($close['cnt'] ?? 0),
                'onlineOpportunities' => (int)($online['cnt'] ?? 0),
                'freeOpportunities' => (int)($free['cnt'] ?? 0),
                'platforms' => $platforms,
                'syncStatus' => 'healthy',
            ],
        ]);
    }

    public static function syncStatus(): mixed
    {
        $lastLog = null;
        try {
            $lastLog = Database::get("SELECT * FROM source_sync_logs WHERE source_key IN ('multi_platform_discovery', 'brabble', 'apish') ORDER BY id DESC LIMIT 1");
        } catch (Throwable) {
            // optional in minimal fixtures
        }
        return Response::json([
            'success' => true,
            'status' => $lastLog['status'] ?? 'idle',
            'inProgress' => false,
            'lastSyncTime' => $lastLog['created_at'] ?? null,
            'durationMs' => (int)($lastLog['duration_ms'] ?? 0),
            'refreshIntervalHours' => 6,
            'providers' => [],
        ]);
    }

    public static function refresh(array $authContext, array $headers): mixed
    {
        $secret = (string)Env::get('CRON_SECRET', '');
        $provided = (string)($headers['x-cron-secret'] ?? '');
        $hasSecret = $secret !== '' && $provided !== '' && hash_equals($secret, $provided);
        $user = $authContext['user'] ?? null;
        $isAdmin = $user && in_array($user['role'] ?? '', ['admin', 'super_admin', 'hackathon_admin'], true);

        if (!$isAdmin && !$hasSecret) {
            if ($user) {
                return Response::error('Administrative permission required to trigger sync.', 403);
            }
            return Response::error('Authentication required to trigger manual synchronization.', 401);
        }
        $result = OpportunitySyncService::syncAll($user['email'] ?? 'scheduled_cron_webhook');
        return Response::json(['success' => true, 'result' => $result]);
    }

    public static function suggestions(array $query): mixed
    {
        $q = trim((string)($query['q'] ?? ''));
        if (strlen($q) < 2) {
            return Response::json(['success' => true, 'suggestions' => []]);
        }
        $term = "%{$q}%";
        $nowSql = gmdate('Y-m-d H:i:s');
        $rows = Database::all(
            'SELECT id, title, organiser, opportunity_type, registration_deadline, source_platform FROM opportunities WHERE (is_active IS NULL OR is_active = 1) AND (registration_deadline IS NULL OR registration_deadline > ?) AND (title LIKE ? OR organiser LIKE ? OR skills LIKE ?) LIMIT 8',
            [$nowSql, $term, $term, $term]
        );
        return Response::json(['success' => true, 'suggestions' => $rows]);
    }

    public static function featured(): mixed
    {
        $nowSql = gmdate('Y-m-d H:i:s');
        $rows = Database::all(
            "SELECT * FROM opportunities WHERE (is_active IS NULL OR is_active = 1) AND registration_status IN ('Open', 'Closing Soon', 'Unverified Deadline') AND (registration_deadline IS NULL OR registration_deadline > ?) ORDER BY is_featured DESC, registration_deadline ASC LIMIT 6",
            [$nowSql]
        );
        return Response::json(['success' => true, 'opportunities' => array_map([self::class, 'parseOpportunity'], $rows)]);
    }

    public static function recommended(array $authContext): mixed
    {
        $nowSql = gmdate('Y-m-d H:i:s');
        $rows = Database::all(
            'SELECT * FROM opportunities WHERE (is_active IS NULL OR is_active = 1) AND (registration_deadline IS NULL OR registration_deadline > ?) ORDER BY is_featured DESC, views_count DESC LIMIT 8',
            [$nowSql]
        );
        return Response::json(['success' => true, 'opportunities' => array_map([self::class, 'parseOpportunity'], $rows)]);
    }

    public static function detail(string $id): mixed
    {
        $row = Database::get('SELECT * FROM opportunities WHERE id = ?', [$id]);
        if (!$row) {
            return Response::error('Opportunity not found.', 404);
        }
        Database::run('UPDATE opportunities SET views_count = COALESCE(views_count, 0) + 1 WHERE id = ?', [$id]);
        return Response::json(['success' => true, 'opportunity' => self::parseOpportunity($row)]);
    }

    public static function saveOpportunity(array $authContext, string $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $opp = Database::get('SELECT id FROM opportunities WHERE id = ?', [$id]);
        if (!$opp) {
            return Response::error('Opportunity not found.', 404);
        }
        $existing = Database::get('SELECT id FROM saved_opportunities WHERE student_email = ? AND opportunity_id = ?', [$user['email'], $id]);
        if (!$existing) {
            Database::run('INSERT INTO saved_opportunities (student_email, opportunity_id) VALUES (?, ?)', [$user['email'], $id]);
        }
        return Response::json(['success' => true, 'message' => 'Opportunity saved!']);
    }

    public static function unsaveOpportunity(array $authContext, string $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        Database::run('DELETE FROM saved_opportunities WHERE student_email = ? AND opportunity_id = ?', [$user['email'], $id]);
        return Response::json(['success' => true, 'message' => 'Removed from saved opportunities.']);
    }

    public static function studentSaved(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all(
            'SELECT o.* FROM opportunities o JOIN saved_opportunities s ON o.id = s.opportunity_id WHERE s.student_email = ? ORDER BY s.id DESC',
            [$user['email']]
        );
        return Response::json(['success' => true, 'saved' => array_map([self::class, 'parseOpportunity'], $rows)]);
    }

    public static function submitHackathon(array $authContext, array $body): mixed
    {
        $title = Security::sanitizeText($body['title'] ?? '', 200);
        $organizer = Security::sanitizeText($body['organizer'] ?? '', 150);
        $deadline = trim((string)($body['registration_deadline'] ?? ''));
        $regUrl = trim((string)($body['registration_url'] ?? ''));
        if ($title === '' || $organizer === '' || $deadline === '' || $regUrl === '') {
            return Response::error('Title, Organizer, Registration Deadline, and Registration URL are required.', 400);
        }
        $submitter = $authContext['user']['email'] ?? Security::sanitizeText($body['submitted_by_email'] ?? 'community', 120);
        $res = Database::run(
            "INSERT INTO hackathons (title, organizer, category, domain, description, eligibility, participation_type, mode, location, registration_deadline, prize_money, registration_url, official_website, status, is_featured, source_type, verification_status, submitted_by_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', 0, 'submission', 'pending_review', ?)",
            [
                $title,
                $organizer,
                Security::sanitizeText($body['category'] ?? 'College Hackathons', 80),
                Security::sanitizeText($body['domain'] ?? 'Open Innovation', 80),
                Security::sanitizeText($body['description'] ?? '', 2000),
                Security::sanitizeText($body['eligibility'] ?? 'Open to College Students', 200),
                Security::sanitizeText($body['participation_type'] ?? 'Team (2-4)', 60),
                Security::sanitizeText($body['mode'] ?? 'Online', 40),
                Security::sanitizeText($body['location'] ?? 'Pan India', 120),
                $deadline,
                Security::sanitizeText($body['prize_money'] ?? 'Certificates & Prizes', 120),
                $regUrl,
                $regUrl,
                $submitter,
            ]
        );
        return Response::json(['success' => true, 'id' => $res['lastID'], 'message' => 'Hackathon submitted for admin moderation! It will go live once verified.']);
    }

    public static function savedHackathons(array $authContext, array $query): mixed
    {
        $user = $authContext['user'] ?? null;
        $isAdmin = $user && in_array($user['role'] ?? '', ['admin', 'super_admin'], true);
        $targetEmail = ($user && !$isAdmin) ? $user['email'] : (string)($query['email'] ?? ($user['email'] ?? ''));
        if ($targetEmail === '') {
            return Response::error('Email required', 400);
        }
        $rows = Database::all(
            'SELECT h.* FROM hackathons h JOIN saved_hackathons s ON h.id = s.hackathon_id WHERE s.student_email = ? ORDER BY h.registration_deadline ASC',
            [$targetEmail]
        );
        return Response::json(['success' => true, 'saved' => $rows]);
    }

    public static function saveHackathon(array $authContext, array $body): mixed
    {
        $user = $authContext['user'] ?? null;
        $reqEmail = trim((string)($body['student_email'] ?? ''));
        $hackId = (int)($body['hackathon_id'] ?? 0);
        $owner = $user['email'] ?? $reqEmail;
        if ($owner === '' || $hackId <= 0) {
            return Response::error('Email and Hackathon ID required.', 400);
        }
        if ($user && $reqEmail !== '' && $reqEmail !== $user['email'] && !in_array($user['role'] ?? '', ['admin', 'super_admin'], true)) {
            return Response::error('Forbidden: Cannot save hackathons under another email.', 403);
        }
        $exists = Database::get('SELECT id FROM saved_hackathons WHERE student_email = ? AND hackathon_id = ?', [$owner, $hackId]);
        if (!$exists) {
            Database::run('INSERT INTO saved_hackathons (student_email, hackathon_id) VALUES (?, ?)', [$owner, $hackId]);
        }
        return Response::json(['success' => true, 'message' => 'Competition bookmarked!']);
    }

    public static function hackathonDetail(int $id): mixed
    {
        $row = Database::get('SELECT * FROM hackathons WHERE id = ?', [$id]);
        if (!$row) {
            return Response::error('Hackathon not found.', 404);
        }
        return Response::json(['success' => true, 'hackathon' => $row]);
    }
}
